/**
 * EOM Cryptographic Security Layer
 * Phase 1: Authentication & Access Control
 * Implements Web Crypto API PBKDF2-SHA256 password hashing,
 * secure token generation, and timing-safe comparison.
 * Plaintext passwords are NEVER stored, exposed, or transmitted insecurely.
 */

const PBKDF2_ITERATIONS = 100000;
const SALT_BYTE_LENGTH = 16;
const HASH_BYTE_LENGTH = 32;

/**
 * Converts ArrayBuffer / Uint8Array to Hex string
 */
export function bufferToHex(buffer: ArrayBuffer | Uint8Array): string {
  const byteArray = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return Array.from(byteArray)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Converts Hex string to Uint8Array
 */
export function hexToBuffer(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
}

/**
 * Generates a cryptographically random salt
 */
export function generateSalt(length = SALT_BYTE_LENGTH): string {
  const salt = new Uint8Array(length);
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues) {
    throw new Error('Secure random generation is unavailable in this runtime.');
  }
  cryptoApi.getRandomValues(salt);
  return bufferToHex(salt);
}

/**
 * Generates a cryptographically secure random token
 */
export function generateSecureToken(prefix = 'eom_tok'): string {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues) {
    throw new Error('Secure random generation is unavailable in this runtime.');
  }
  const randomBytes = new Uint8Array(24);
  cryptoApi.getRandomValues(randomBytes);
  const timestamp = Date.now().toString(36);
  return `${prefix}_${timestamp}_${bufferToHex(randomBytes)}`;
}

/**
 * Generates a 6-digit numeric verification code using the platform CSPRNG.
 */
export function generateNumericCode(length = 6): string {
  if (!Number.isInteger(length) || length < 4 || length > 10) {
    throw new Error('Verification code length must be between 4 and 10 digits.');
  }
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues) {
    throw new Error('Secure random generation is unavailable in this runtime.');
  }
  const limit = Math.floor(0x100000000 / Math.pow(10, length)) * Math.pow(10, length);
  let value = 0;
  do {
    const buffer = new Uint32Array(1);
    cryptoApi.getRandomValues(buffer);
    value = buffer[0];
  } while (value >= limit);
  return (value % Math.pow(10, length)).toString().padStart(length, '0');
}

/**
 * Computes a PBKDF2-SHA256 password hash using a provided salt.
 * Fails closed if Web Crypto is unavailable; never substitutes a weak hash.
 */
export async function hashPassword(password: string, saltHex: string): Promise<string> {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.subtle) {
    throw new Error('Secure password hashing is unavailable in this runtime.');
  }

  const encoder = new TextEncoder();
  const passwordBuffer = encoder.encode(password);
  const saltBuffer = hexToBuffer(saltHex);
  const keyMaterial = await cryptoApi.subtle.importKey(
    'raw',
    passwordBuffer,
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const derivedBits = await cryptoApi.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    keyMaterial,
    HASH_BYTE_LENGTH * 8
  );

  return bufferToHex(derivedBits);
}

/**
 * Timing-safe string comparison to prevent side-channel timing attacks
 */
export function timingSafeEqual(a: string, b: string): boolean {
  const length = Math.max(a.length, b.length);
  let difference = a.length ^ b.length;
  for (let i = 0; i < length; i++) {
    difference |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return difference === 0;
}
