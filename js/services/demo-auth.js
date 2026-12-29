export const STAFF_ACCOUNTS_KEY = "ridewise-demo-staff-accounts-v1";
export const DEMO_STAFF_SESSION_KEY = "ridewise-demo-staff-session-v1";

const ITERATIONS = 120000;

function requireCrypto() {
  if (!window.crypto?.subtle || !window.crypto.getRandomValues) {
    throw new Error("Local demo account passwords need a secure browser context (localhost or HTTPS).");
  }
}

function toHex(bytes) {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function createDemoPasswordRecord(password) {
  requireCrypto();
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const key = await window.crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const hash = await window.crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" },
    key,
    256,
  );
  return { salt: toHex(salt), hash: toHex(hash), iterations: ITERATIONS };
}

export async function verifyDemoPassword(password, record) {
  requireCrypto();
  if (!record || typeof record.salt !== "string" || typeof record.hash !== "string" || record.iterations !== ITERATIONS) {
    return false;
  }
  const salt = Uint8Array.from(record.salt.match(/.{2}/g) || [], (byte) => Number.parseInt(byte, 16));
  if (!/^[a-f0-9]{32}$/i.test(record.salt) || salt.length !== 16 || !/^[a-f0-9]{64}$/i.test(record.hash)) {
    return false;
  }
  const key = await window.crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const hash = await window.crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" },
    key,
    256,
  );
  return toHex(hash) === record.hash;
}
