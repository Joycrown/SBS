import { describe, expect, it } from 'vitest';
import {
  checkPassword,
  formatPhone,
  isValidPassword,
  suggestSurname,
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
   * A digit is deliberately not required: a starting password is a surname, which is letters only.
   * Six characters, because that is what Supabase Auth refuses below on production.
   */
  it('requires six characters including a letter', () => {
    expect(isValidPassword('Sbs2026pass')).toBe(true);
    expect(isValidPassword('Adeyemi')).toBe(true);
    expect(isValidPassword('AleAle')).toBe(true);
    expect(isValidPassword('Imani')).toBe(false);
    expect(isValidPassword('ab')).toBe(false);
    expect(isValidPassword('12345678')).toBe(false);
  });
});

describe('surnamePassword', () => {
  /*
   * Takes the surname it is given rather than parsing a full name.
   *
   * The name is no longer picked apart: "Ayoade Olaniyan" and "Olaniyan Ayoade" are the same two
   * names in opposite orders, and no rule can tell which is the surname. The person entering the
   * record says, and this only decides whether what they said is usable as a password.
   */
  it('uses the surname as entered, capitalisation and all', () => {
    expect(surnamePassword('Adeyemi')).toBe('Adeyemi');
    expect(surnamePassword('  Danjuma  ')).toBe('Danjuma');
    expect(surnamePassword('Olaifa')).toBe('Olaifa');
  });

  it('writes a short surname again until it is long enough for Supabase', () => {
    expect(surnamePassword('Ale')).toBe('AleAle');
    expect(surnamePassword('Imani')).toBe('ImaniImani');
    expect(surnamePassword('eze')).toBe('ezeeze');
    expect(surnamePassword('Li')).toBe('LiLiLi');
  });

  it('only ever produces a password the sign-in will accept', () => {
    for (const surname of ['O', 'Li', 'Ige', 'Awe', 'Oyeto', 'Asake', 'Gideon']) {
      expect(isValidPassword(surnamePassword(surname) ?? '')).toBe(true);
    }
  });

  it('refuses anything unusable as a password', () => {
    expect(surnamePassword('')).toBeNull();
    expect(surnamePassword('   ')).toBeNull();
    expect(surnamePassword(null)).toBeNull();
    expect(surnamePassword(undefined)).toBeNull();
    // No letter at all: a password of digits is not a name anyone was told.
    expect(surnamePassword('123')).toBeNull();
  });
});

describe('suggestSurname', () => {
  /*
   * A suggestion, not a decision. It fills the field so the common case needs no typing, and the
   * administrator corrects it when the name is written surname first.
   */
  it('offers the last word of the name', () => {
    expect(suggestSurname('Grace Adeyemi')).toBe('Adeyemi');
    expect(suggestSurname('Olaniyan Ayoade Samuel')).toBe('Samuel');
    expect(suggestSurname('  Musa   Danjuma  ')).toBe('Danjuma');
  });

  it('offers nothing for a single-word name, since there is no surname to pick', () => {
    expect(suggestSurname('Ayoade')).toBe('');
    expect(suggestSurname('')).toBe('');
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
