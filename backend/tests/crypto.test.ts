import { describe, expect, test } from "bun:test";
import { env } from "../src/env";
import { encryptSecret, decryptSecret } from "../src/lib/crypto";

describe("secret column encryption", () => {
  test("roundtrips when a key is set", () => {
    env.secretsEncKey = "test-key";
    const enc = encryptSecret("my-channel-secret");
    expect(enc).toStartWith("enc:v1:");
    expect(enc).not.toContain("my-channel-secret");
    expect(decryptSecret(enc)).toBe("my-channel-secret");
    // Never double-encrypts.
    expect(encryptSecret(enc)).toBe(enc);
    env.secretsEncKey = "";
  });

  test("passes plaintext through untouched (no key / legacy rows)", () => {
    env.secretsEncKey = "";
    expect(encryptSecret("plain")).toBe("plain");
    expect(decryptSecret("plain")).toBe("plain");
    expect(decryptSecret("")).toBe("");
  });

  test("refuses to decrypt without the key", () => {
    env.secretsEncKey = "test-key";
    const enc = encryptSecret("s");
    env.secretsEncKey = "";
    expect(() => decryptSecret(enc)).toThrow();
  });

  test("fails on tampered ciphertext", () => {
    env.secretsEncKey = "test-key";
    const enc = encryptSecret("s");
    const tampered = enc.slice(0, -2) + (enc.endsWith("aa") ? "bb" : "aa");
    expect(() => decryptSecret(tampered)).toThrow();
    env.secretsEncKey = "";
  });
});
