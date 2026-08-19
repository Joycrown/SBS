import { describe, expect, it } from 'vitest';
import {
  checkPassword,
  formatPhone,
  isValidPassword,
  isValidPhone,
  normalisePhone,
  validateSignIn,
} from './credentials';

describe('isValidPhone', () => {
  it('accepts the Nigerian mobile prefixes', () => {
    for (const phone of ['08030000001', '07011122233', '09099887766', '08188990011']) {
      expect(isValidPhone(phone)).toBe(true);
    }
  });

  it('accepts a number written with spaces or dashes', () => {
    expect(isValidPhone('0803 000 0001')).toBe(true);
    expect(isValidPhone('0803-000-0001')).toBe(true);
  });

  it('accepts the international form', () => {
    expect(isValidPhone('2348030000001')).toBe(true);
    expect(isValidPhone('+234 803 000 0001')).toBe(true);
  });

  it('rejects a number of the wrong length', () => {
    expect(isValidPhone('080300000')).toBe(false);
    expect(isValidPhone('080300000012')).toBe(false);
  });

  it('rejects a landline or unknown prefix', () => {
    expect(isValidPhone('01234567890')).toBe(false);
    expect(isValidPhone('08530000001')).toBe(false);
  });

  it('rejects blank and non-numeric input', () => {
    expect(isValidPhone('')).toBe(false);
    expect(isValidPhone('not a phone')).toBe(false);
  });
});

describe('normalisePhone', () => {
  it('converts the international form to local', () => {
    expect(normalisePhone('2348030000001')).toBe('08030000001');
    expect(normalisePhone('+234 803 000 0001')).toBe('08030000001');
  });

  it('leaves a local number unchanged', () => {
    expect(normalisePhone('0803 000 0001')).toBe('08030000001');
  });
});

describe('formatPhone', () => {
  it('groups digits as they are typed', () => {
    expect(formatPhone('0803')).toBe('0803');
    expect(formatPhone('0803000')).toBe('0803 000');
    expect(formatPhone('08030000001')).toBe('0803 000 0001');
  });

  it('stops at eleven digits', () => {
    expect(formatPhone('080300000019999')).toBe('0803 000 0001');
  });
});

describe('checkPassword', () => {
  it('reports each rule independently', () => {
    expect(checkPassword('short1')).toEqual({
      hasMinLength: false,
      hasLetter: true,
      hasNumber: true,
    });
    expect(checkPassword('alllettersonly')).toEqual({
      hasMinLength: true,
      hasLetter: true,
      hasNumber: false,
    });
    expect(checkPassword('12345678')).toEqual({
      hasMinLength: true,
      hasLetter: false,
      hasNumber: true,
    });
  });
});

describe('isValidPassword', () => {
  it('requires eight characters with a letter and a number', () => {
    expect(isValidPassword('Sbs2026pass')).toBe(true);
    expect(isValidPassword('shorty1')).toBe(false);
    expect(isValidPassword('nonumbershere')).toBe(false);
    expect(isValidPassword('12345678')).toBe(false);
  });
});

describe('validateSignIn', () => {
  it('passes a well-formed pair', () => {
    expect(validateSignIn('08030000001', 'anything')).toBeNull();
  });

  it('reports a missing phone before an invalid one', () => {
    expect(validateSignIn('', 'password')).toBe('phone_required');
  });

  it('reports an invalid phone', () => {
    expect(validateSignIn('123', 'password')).toBe('phone_invalid');
  });

  it('reports a missing password only once the phone is valid', () => {
    expect(validateSignIn('08030000001', '')).toBe('password_required');
  });
});
