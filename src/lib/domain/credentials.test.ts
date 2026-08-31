import { describe, expect, it } from 'vitest';
import {
  checkPassword,
  formatPhone,
  isValidPassword,
  surnamePassword,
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
    expect(checkPassword('ab')).toEqual({ hasMinLength: false, hasLetter: true });
    expect(checkPassword('Adeyemi')).toEqual({ hasMinLength: true, hasLetter: true });
    expect(checkPassword('12345678')).toEqual({ hasMinLength: true, hasLetter: false });
  });
});

describe('isValidPassword', () => {
  /*
   * A digit is deliberately no longer required, and the minimum is three.
   *
   * A new worker's starting password is their surname, which is letters only and often short, so a
   * stricter rule would reject the very password the app generates.
   */
  it('requires three characters including a letter', () => {
    expect(isValidPassword('Sbs2026pass')).toBe(true);
    expect(isValidPassword('Adeyemi')).toBe(true);
    expect(isValidPassword('Ada')).toBe(true);
    expect(isValidPassword('ab')).toBe(false);
    expect(isValidPassword('12345678')).toBe(false);
  });
});

describe('surnamePassword', () => {
  it('takes the last word of the name', () => {
    expect(surnamePassword('Grace Adeyemi')).toBe('Adeyemi');
    expect(surnamePassword('Olaniyan Ayoade Samuel')).toBe('Samuel');
    expect(surnamePassword('  Musa   Danjuma  ')).toBe('Danjuma');
  });

  it('refuses names with nothing usable to take', () => {
    // One word: there is no surname to distinguish from the given name.
    expect(surnamePassword('Ayoade')).toBeNull();
    // Shorter than the minimum, so it would be rejected as a password anyway.
    expect(surnamePassword('Grace Ad')).toBeNull();
    expect(surnamePassword('')).toBeNull();
    expect(surnamePassword('Grace 123')).toBeNull();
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

describe('phone numbers exported from a spreadsheet', () => {
  // Excel reads a phone column as a number, so every leading zero is gone from the CSV it writes.
  it('restores a zero the spreadsheet dropped', () => {
    expect(isValidPhone('8031000101')).toBe(true);
    expect(normalisePhone('8031000101')).toBe('08031000101');
  });

  it('accepts every network code without its zero', () => {
    for (const digits of ['7031000101', '8031000101', '9031000101', '8131000101']) {
      expect(isValidPhone(digits)).toBe(true);
    }
  });

  it('refuses scientific notation rather than reading a different number from it', () => {
    // 2.3480310001E+12 strips to 23480310001, which is 11 digits opening 234 and would normalise
    // to a valid-looking number that is not the one anybody typed.
    expect(isValidPhone('2.3480310001E+12')).toBe(false);
    expect(isValidPhone('2.34803E+12')).toBe(false);
  });

  it('still refuses a number that is simply too short', () => {
    expect(isValidPhone('803100010')).toBe(false);
  });

  it('still refuses an invalid network code, with or without the zero', () => {
    expect(isValidPhone('06031000101')).toBe(false);
    expect(isValidPhone('6031000101')).toBe(false);
  });
});
