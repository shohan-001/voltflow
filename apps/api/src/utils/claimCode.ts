import crypto from 'node:crypto';

// Unambiguous 31-character alphabet (excludes 0, O, 1, I, L)
const UNAMBIGUOUS_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/**
 * Normalizes user-supplied claim codes:
 * Trims whitespace, uppercases, and strips dashes and spaces.
 */
export function normalizeClaimCode(input: string): string {
  return (input || '').trim().toUpperCase().replace(/[-\s]/g, '');
}

/**
 * Generates an unambiguous 10-character claim code in XXXXX-XXXXX format
 * using crypto.randomInt for cryptographically secure randomness.
 */
export function generateClaimCode(): string {
  let chars = '';
  for (let i = 0; i < 10; i++) {
    const idx = crypto.randomInt(0, UNAMBIGUOUS_ALPHABET.length);
    chars += UNAMBIGUOUS_ALPHABET[idx];
  }
  return `${chars.slice(0, 5)}-${chars.slice(5, 10)}`;
}

/**
 * Computes the HMAC-SHA256 hash of a normalized claim code.
 * Formatted as "hmac-sha256$" + hex digest.
 */
export function hashClaimCode(normalizedCode: string, pepper: string): string {
  const hmac = crypto.createHmac('sha256', pepper);
  hmac.update(normalizedCode, 'utf8');
  return `hmac-sha256$${hmac.digest('hex')}`;
}

/**
 * Verifies a supplied claim code against a stored hash in constant time
 * using crypto.timingSafeEqual to prevent side-channel timing attacks.
 */
export function verifyClaimCode(
  providedCode: string,
  storedHash: string,
  pepper: string
): boolean {
  if (!storedHash || !storedHash.startsWith('hmac-sha256$')) {
    return false;
  }

  const normalized = normalizeClaimCode(providedCode);
  const computedHash = hashClaimCode(normalized, pepper);

  const bufProvided = Buffer.from(computedHash, 'utf8');
  const bufStored = Buffer.from(storedHash, 'utf8');

  if (bufProvided.length !== bufStored.length) {
    // Perform dummy comparison against itself to equalize timing profile before returning false
    crypto.timingSafeEqual(bufProvided, bufProvided);
    return false;
  }

  return crypto.timingSafeEqual(bufProvided, bufStored);
}
