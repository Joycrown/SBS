export const MIN_PASSWORD_LENGTH = 8;

/** Nigerian mobile numbers: 11 digits starting 070, 080, 081, 090 or 091. */
const LOCAL_PATTERN = /^0[789][01]\d{8}$/;
const INTERNATIONAL_PATTERN = /^234[789][01]\d{8}$/;

export function normalisePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');

  if (digits.startsWith('234')) return `0${digits.slice(3)}`;
  return digits;
}

export function isValidPhone(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  return LOCAL_PATTERN.test(digits) || INTERNATIONAL_PATTERN.test(digits);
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
