import { describe, expect, it } from 'vitest';
import { initials } from './Avatar';

describe('initials', () => {
  it('takes the first and last name initials', () => {
    expect(initials('Adebayo Okafor')).toBe('AO');
    expect(initials('Titilayo Grace Aluko')).toBe('TA');
  });

  it('handles a single name', () => {
    expect(initials('Adebayo')).toBe('A');
  });

  it('tolerates extra whitespace', () => {
    expect(initials('  Adebayo   Okafor  ')).toBe('AO');
  });

  it('falls back when the name is blank', () => {
    expect(initials('')).toBe('?');
    expect(initials('   ')).toBe('?');
  });
});
