/*
 * Matches Supabase Auth's own minimum on production, which is its default of six.
 *
 * It was briefly three, so that any surname could be used as-is as a starting password. Production
 * kept Supabase's six, and every worker with a surname under six letters was refused a sign-in. So
 * the floor is six again, and a short surname is repeated to reach it instead — see
 * `surnamePassword`. A lower number here would only let people choose passwords Supabase refuses.
 */
export const MIN_PASSWORD_LENGTH = 6;

/** Nigerian mobile numbers: 11 digits starting 070, 080, 081, 090 or 091. */
const LOCAL_PATTERN = /^0[789][01]\d{8}$/;
// No separate international pattern: normalisePhone folds a 234 prefix into the local form first,
// so every number is judged against one shape.

/** A mobile that lost its leading zero: ten digits opening on a valid network code. */
const MISSING_ZERO_PATTERN = /^[789][01]\d{8}$/;

export function normalisePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');

  if (digits.startsWith('234')) return `0${digits.slice(3)}`;

  /*
   * Restores a zero a spreadsheet ate. Excel reads a phone column as a number, so 08031000101 is
   * stored as 8031000101 and every row of an exported CSV arrives one digit short. Ten digits
   * opening 70/71/80/81/90/91 cannot be anything but a Nigerian mobile missing its zero, so this
   * is a repair rather than a guess.
   */
  if (MISSING_ZERO_PATTERN.test(digits)) return `0${digits}`;

  return digits;
}

export function isValidPhone(raw: string): boolean {
  /*
   * Scientific notation is refused outright rather than stripped to digits. Excel writes a long
   * number as 2.3480310001E+12, and discarding the punctuation leaves an 11-digit string that
   * passes every check while being a different number entirely. Phone is the login, so importing a
   * plausible wrong one is worse than rejecting the row and asking for it as text.
   */
  if (/e[+-]?\d/i.test(raw)) return false;

  // Otherwise judged by what would be stored, not by how it was typed or exported.
  return LOCAL_PATTERN.test(normalisePhone(raw));
}

export function formatPhone(raw: string): string {
  const digits = normalisePhone(raw).slice(0, 11);
  if (digits.length <= 4) return digits;
  if (digits.length <= 7) return `${digits.slice(0, 4)} ${digits.slice(4)}`;
  return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
}

export interface PasswordCheck {
  hasMinLength: boolean;
  hasLetter: boolean;
}

export function checkPassword(value: string): PasswordCheck {
  return {
    hasMinLength: value.length >= MIN_PASSWORD_LENGTH,
    hasLetter: /[a-zA-Z]/.test(value),
  };
}

export function isValidPassword(value: string): boolean {
  const check = checkPassword(value);
  return check.hasMinLength && check.hasLetter;
}

/**
 * A worker's starting password, from the surname they were recorded under.
 *
 * Taken from a field of its own rather than inferred from the full name. Guessing meant taking the
 * last word, which assumes given-name-first — and names here are as often written surname-first, so
 * "Ayoade Olaniyan" and "Olaniyan Ayoade" would have produced opposite passwords with no way for the
 * app to know which was right.
 *
 * Capitalisation is kept as entered: the worker is told this verbally and will type it as it appears
 * on the roster.
 *
 * A surname shorter than the minimum is written again until it reaches it: Ale becomes AleAle, and
 * Imani becomes ImaniImani. One rule anyone can be told, rather than a padding they would have to
 * be given.
 *
 * Returns null when there is nothing usable — blank, or holding no letter. Callers fall back to the
 * emailed invitation rather than setting a password nobody could be told.
 */
export function surnamePassword(surname: string | null | undefined): string | null {
  const trimmed = surname?.trim() ?? '';

  if (trimmed === '' || !/[a-zA-Z]/.test(trimmed)) return null;
  return trimmed.repeat(surnameRepeats(trimmed));
}

/** How many times a surname is written to make its starting password: once, unless it is short. */
export function surnameRepeats(surname: string): number {
  const length = surname.trim().length;
  return length === 0 ? 0 : Math.ceil(MIN_PASSWORD_LENGTH / length);
}

/**
 * A surname suggested from a full name, to prefill the field rather than decide it.
 *
 * The last word, which is right for a name written given-name-first. Only a starting point: the
 * administrator sees it in an editable field and corrects it when the order is the other way round.
 */
export function suggestSurname(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter((word) => word !== '');
  return words.length < 2 ? '' : (words[words.length - 1] ?? '');
}

export type SignInError = 'phone_required' | 'phone_invalid' | 'password_required';

export function validateSignIn(phone: string, password: string): SignInError | null {
  if (phone.trim() === '') return 'phone_required';
  if (!isValidPhone(phone)) return 'phone_invalid';
  if (password === '') return 'password_required';
  return null;
}

export const SIGN_IN_MESSAGES: Record<SignInError, string> = {
  phone_required: 'Enter your phone number',
  phone_invalid: 'Enter an 11-digit Nigerian phone number',
  password_required: 'Enter your password',
};
