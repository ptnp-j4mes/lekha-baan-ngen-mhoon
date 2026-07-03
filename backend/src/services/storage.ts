import { mkdir, unlink } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { env } from "../env";

// Two drivers behind one fn pair, picked by STORAGE_DRIVER:
//  - local (default): files under LOCAL_STORAGE_PATH; imageUrl = filesystem path.
//  - s3: Bun's built-in S3 client (works with AWS S3 / MinIO / R2); credentials + bucket come
//    from the standard env vars (S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_BUCKET,
//    S3_ENDPOINT, S3_REGION); imageUrl = "s3://<key>".
const S3_PREFIX = "s3://";

const slipKey = (submissionId: string, ext: string) => {
  const now = new Date();
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `slips/${yyyy}/${mm}/${submissionId}.${ext}`;
};

export async function storeSlip(submissionId: string, data: Buffer, ext = "jpg"): Promise<string> {
  const key = slipKey(submissionId, ext);
  if (env.storageDriver === "s3") {
    await Bun.s3.write(key, data);
    return `${S3_PREFIX}${key}`;
  }
  const path = join(env.localStoragePath, key);
  await mkdir(dirname(path), { recursive: true });
  await Bun.write(path, data);
  return path;
}

export type DeleteSlipResult = "deleted" | "missing" | "skipped";

// Delete a slip. S3 urls delete by key; local paths only if they resolve inside the configured
// storage root. Refuses (returns "skipped") on anything else — e.g. traversal or a path from a
// previous/different storage config — never throws on those.
export async function deleteSlipFile(path: string): Promise<DeleteSlipResult> {
  if (path.startsWith(S3_PREFIX)) {
    if (env.storageDriver !== "s3") return "skipped"; // s3 url but no s3 config -> leave it
    await Bun.s3.delete(path.slice(S3_PREFIX.length));
    return "deleted"; // S3 delete is idempotent: deleting a missing key succeeds
  }
  const root = resolve(env.localStoragePath);
  const target = resolve(path);
  if (target !== root && !target.startsWith(root + sep)) return "skipped";
  try {
    await unlink(target);
    return "deleted";
  } catch (e: any) {
    if (e?.code === "ENOENT") return "missing";
    throw e;
  }
}
