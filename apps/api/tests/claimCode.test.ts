import { describe, expect, it } from 'vitest';
import {
  generateClaimCode,
  hashClaimCode,
  normalizeClaimCode,
  verifyClaimCode,
} from '../src/utils/claimCode';

describe('Claim Code Utilities', () => {
  const pepper = 'test_pepper_at_least_32_characters_long_for_security';

  it('generates 10-character code in XXXXX-XXXXX format using unambiguous alphabet', () => {
    const code = generateClaimCode();
    expect(code).toMatch(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{5}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{5}$/);

    // Assert absence of visually ambiguous characters: 0, O, 1, I, L
    expect(code).not.toMatch(/[01OILoil]/);
  });

  it('normalizes claim codes by trimming, uppercasing, and stripping hyphens and whitespace', () => {
    expect(normalizeClaimCode(' abc23-def45 ')).toBe('ABC23DEF45');
    expect(normalizeClaimCode('abc 23 - def 45')).toBe('ABC23DEF45');
    expect(normalizeClaimCode('23456-789AB')).toBe('23456789AB');
  });

  it('hashes normalized code with HMAC-SHA256 and prefix', () => {
    const normalized = normalizeClaimCode('ABC23DEF45');
    const hash = hashClaimCode(normalized, pepper);
    expect(hash).toMatch(/^hmac-sha256\$[0-9a-f]{64}$/);

    // Consistency check
    const hash2 = hashClaimCode(normalized, pepper);
    expect(hash).toBe(hash2);
  });

  it('verifies valid claim code in constant time', () => {
    const code = '7K9M2-4P8QX';
    const normalized = normalizeClaimCode(code);
    const hash = hashClaimCode(normalized, pepper);

    expect(verifyClaimCode(code, hash, pepper)).toBe(true);
    expect(verifyClaimCode('7k9m2-4p8qx', hash, pepper)).toBe(true);
    expect(verifyClaimCode('7K9M2 4P8QX', hash, pepper)).toBe(true);
  });

  it('rejects invalid claim codes', () => {
    const code = '7K9M2-4P8QX';
    const normalized = normalizeClaimCode(code);
    const hash = hashClaimCode(normalized, pepper);

    expect(verifyClaimCode('WRONG-CODE1', hash, pepper)).toBe(false);
    expect(verifyClaimCode('7K9M2-4P8QY', hash, pepper)).toBe(false);
  });

  it('handles mismatched hash lengths and malformed hashes safely in constant time', () => {
    const code = '7K9M2-4P8QX';
    // Malformed hash (shorter length)
    expect(verifyClaimCode(code, 'hmac-sha256$short', pepper)).toBe(false);
    // Malformed hash (different prefix)
    expect(verifyClaimCode(code, 'sha256$somehash', pepper)).toBe(false);
    // Empty hash
    expect(verifyClaimCode(code, '', pepper)).toBe(false);
  });
});
