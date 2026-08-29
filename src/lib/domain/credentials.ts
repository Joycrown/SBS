export const MIN_PASSWORD_LENGTH = 8;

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
  hasNumber: boolean;
}

export function checkPassword(value: string): PasswordCheck {
  return {
    hasMinLength: value.length >= MIN_PASSWORD_LENGTH,
    hasLetter: /[a-zA-Z]/.test(value),
    hasNumber: /\d/.test(value),
  };
}

export function isValidPassword(value: string): boolean {
  const check = checkPassword(value);
  return check.hasMinLength && check.hasLetter && check.hasNumber;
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
