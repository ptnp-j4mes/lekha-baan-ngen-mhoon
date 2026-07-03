// One-time migration: encrypt any plaintext LINE OA secrets already in the DB.
// Run after setting SECRETS_ENC_KEY:  bun scripts/encrypt-oa-secrets.ts
// Idempotent — already-encrypted values (enc:v1: prefix) are left alone.
import { prisma } from "../src/lib/prisma";
import { env } from "../src/env";
import { encryptSecret } from "../src/lib/crypto";

if (!env.secretsEncKey) throw new Error("SECRETS_ENC_KEY not set — nothing to encrypt with.");

const oas = await prisma.lineOaAccount.findMany();
let updated = 0;
for (const oa of oas) {
  const channelSecret = encryptSecret(oa.channelSecret);
  const channelAccessToken = encryptSecret(oa.channelAccessToken);
  if (channelSecret === oa.channelSecret && channelAccessToken === oa.channelAccessToken) continue;
  await prisma.lineOaAccount.update({ where: { id: oa.id }, data: { channelSecret, channelAccessToken } });
  updated++;
}
console.log(`encrypted secrets for ${updated}/${oas.length} LINE OA accounts`);
await prisma.$disconnect();
