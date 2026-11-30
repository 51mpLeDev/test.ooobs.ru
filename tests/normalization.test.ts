import { describe, expect, it } from 'vitest';
import { normalizeEmail, normalizePhone } from '../src/services/NormalizationService.js';

describe('phone normalization', () => {
  it('normalizes +7XXXXXXXXXX', () => {
    expect(normalizePhone('+79991234567')).toBe('+79991234567');
  });

  it('normalizes 8XXXXXXXXXX', () => {
    expect(normalizePhone('8 999 123 45 67')).toBe('+79991234567');
  });

  it('normalizes 10-digit local number', () => {
    expect(normalizePhone('9005551212')).toBe('+79005551212');
  });

  it('drops invalid phone', () => {
    expect(normalizePhone('123')).toBeNull();
    expect(normalizePhone('не указан')).toBeNull();
    expect(normalizePhone('abc')).toBeNull();
  });
});

describe('email normalization', () => {
  it('trims and lowercases valid email', () => {
    expect(normalizeEmail('  BOB@site.ru ')).toBe('bob@site.ru');
  });

  it('drops invalid email', () => {
    expect(normalizeEmail('')).toBeNull();
    expect(normalizeEmail('not-an-email')).toBeNull();
  });
});
