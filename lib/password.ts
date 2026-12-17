import { randomInt } from "node:crypto";

// Huruf yang mudah tertukar (I, l, O, o, 1) sengaja tidak dipakai.
const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const MIN_PASSWORD_LENGTH = 8;

/** Password acak untuk user baru / hasil reset password. */
export function generateTemporaryPassword(length = 12): string {
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(0, ALPHABET.length)];
  return out;
}
