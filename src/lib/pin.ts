import { createHmac, randomBytes, scrypt, timingSafeEqual } from "crypto";

// Server-only. The PIN is never stored in plain text.

function scryptAsync(pin: string, salt: Buffer, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(pin, salt, keylen, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(pin, salt, 32);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

export async function verifyPin(pin: string, stored: string): Promise<boolean> {
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = await scryptAsync(pin, Buffer.from(saltHex, "hex"), expected.length);
  return timingSafeEqual(actual, expected);
}

// After a correct PIN, the server hands out a short-lived token. It's an HMAC
// keyed with the stored PIN hash, so it can't be forged and it stops working
// if the PIN hash changes.
export function makeToken(postId: string, pinHash: string, ttlSeconds: number): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = createHmac("sha256", pinHash).update(`${postId}.${exp}`).digest("hex");
  return `${exp}.${sig}`;
}

export function checkToken(token: string, postId: string, pinHash: string): boolean {
  const [expStr, sig] = token.split(".");
  const exp = Number(expStr);
  if (!exp || !sig || exp * 1000 < Date.now()) return false;
  const expected = createHmac("sha256", pinHash).update(`${postId}.${exp}`).digest("hex");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
