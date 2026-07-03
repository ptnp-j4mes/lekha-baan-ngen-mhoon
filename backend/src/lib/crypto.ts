import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto";
import { env } from "../env";

// Column encryption for LINE OA secrets (AES-256-GCM). Values are stored as
// "enc:v1:<iv>:<tag>:<ciphertext>" (base64url). Anything without the prefix is treated as
// plaintext and passed through, so pre-encryption rows keep working and no key = no-op (dev).
// ponytail: single static key from SECRETS_ENC_KEY; add key ids to the prefix if rotation is ever needed.
const PREFIX = "enc:v1:";

const key = () =>
  env.secretsEncKey ? createHash("sha256").update(env.secretsEncKey).digest() : null;

export function encryptSecret(plain: string): string {
  const k = key();
  if (!k || !plain || plain.startsWith(PREFIX)) return plain;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", k, iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${PREFIX}${iv.toString("base64url")}:${cipher.getAuthTag().toString("base64url")}:${enc.toString("base64url")}`;
}

export function decryptSecret(stored: string): string {
  if (!stored || !stored.startsWith(PREFIX)) return stored; // plaintext passthrough
  const k = key();
  if (!k) throw new Error("SECRETS_ENC_KEY not set but encrypted secret found");
  const [iv, tag, data] = stored.slice(PREFIX.length).split(":");
  const decipher = createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}
