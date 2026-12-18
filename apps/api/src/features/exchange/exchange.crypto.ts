import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "@/config/env.js";
import { AppError } from "@/core/errors/index.js";

/**
 * AES-256-GCM for members' exchange keys. Output: v1.<iv>.<tag>.<ciphertext>, all base64.
 * The AAD binds a ciphertext to its owner, so a row copied to another member does not decrypt.
 * Fails closed: no valid EXCHANGE_KEYS_SECRET, no encrypt and no decrypt.
 */
function key(): Buffer {
  const raw = env.EXCHANGE_KEYS_SECRET;
  const k = raw ? Buffer.from(raw, "base64") : null;
  if (!k || k.length !== 32) throw new AppError("Exchange connections are not configured", 503);
  return k;
}

export function encrypt(plain: string, aad: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv).setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), ct.toString("base64")].join(".");
}

export function decrypt(blob: string, aad: string): string {
  const [v, iv, tag, ct] = blob.split(".");
  if (v !== "v1" || !iv || !tag || !ct) throw new AppError("Stored exchange key is unreadable", 500);
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64")).setAAD(Buffer.from(aad));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
}
