// Password hashing. Node-only, deliberately kept OUT of lib/auth.ts.
//
// auth.ts is imported by middleware, which runs in the Edge Runtime where
// node:crypto is unavailable. scrypt has no Web Crypto equivalent, so it lives
// here and is imported only by route handlers and scripts, which run on Node.

import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const SCRYPT_KEYLEN = 64;

export function hashPassword(password: string, salt = randomBytes(16).toString("hex")): { hash: string; salt: string } {
  return { hash: scryptSync(password, salt, SCRYPT_KEYLEN).toString("hex"), salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const candidate = scryptSync(password, salt, SCRYPT_KEYLEN);
  const expected = Buffer.from(hash, "hex");
  if (candidate.length !== expected.length) return false;
  return timingSafeEqual(candidate, expected);
}

/** Refuse trivially guessable passwords at creation time. */
export function passwordProblems(password: string): string[] {
  const problems: string[] = [];
  if (password.length < 12) problems.push("must be at least 12 characters");
  if (!/[a-z]/.test(password)) problems.push("must contain a lowercase letter");
  if (!/[A-Z]/.test(password)) problems.push("must contain an uppercase letter");
  if (!/\d/.test(password)) problems.push("must contain a digit");
  return problems;
}
