/*
 * Small helpers for the words inside a letter. Nothing here decides how a letter looks.
 */

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * For anything a person typed — a name, a decline reason, who invited a visitor — before it goes
 * into a letter. Copy written here may carry `<strong>`; a value typed into a form must not.
 */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ENTITIES[char] ?? char);
}

/**
 * The reverse, for the plain-text half, so a reader never sees `&amp;` where someone typed `&`.
 * Ampersand last: decoding it first would turn an escaped `&amp;lt;` into a `<` nobody typed.
 */
export function unescapeHtml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/**
 * The name to open a letter with: the given name where it can be told apart, the full name where
 * it cannot.
 *
 * Names here are written in either order, so the first word is as likely to be a surname as not —
 * "Dear Adeyemi" to someone called Grace is worse than no first name at all. The recorded surname
 * is what makes it safe: take that word out and the first one left is a given name. Without a
 * surname, or when it does not appear in the full name as a single word, the full name is used:
 * formal, but never wrong.
 */
export function greetingName(fullName: string, surname?: string | null): string {
  const full = fullName.trim();
  const known = surname?.trim().toLowerCase() ?? '';
  if (known === '') return full;

  const words = full.split(/\s+/).filter((word) => word !== '');
  const index = words.findIndex((word) => word.toLowerCase() === known);
  if (index === -1) return full;

  return words.find((_, position) => position !== index) ?? full;
}

const NUMBER_WORDS = [
  'no',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
] as const;

/** A small count the way a letter writes it — "five", not "5". Larger counts stay as digits. */
export function inWords(count: number): string {
  return NUMBER_WORDS[count] ?? String(count);
}
