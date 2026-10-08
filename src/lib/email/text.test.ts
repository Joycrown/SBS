import { describe, expect, it } from 'vitest';
import { escapeHtml, greetingName, inWords, unescapeHtml } from './text';

describe('greetingName', () => {
  it('finds the given name whichever order the name was written in', () => {
    expect(greetingName('Grace Adeyemi', 'Adeyemi')).toBe('Grace');
    expect(greetingName('Adeyemi Grace', 'Adeyemi')).toBe('Grace');
    expect(greetingName('Olaniyan Ayoade Tobi', 'olaniyan')).toBe('Ayoade');
  });

  it('uses the full name rather than guess when the surname cannot be found', () => {
    expect(greetingName('Adeyemi Grace')).toBe('Adeyemi Grace');
    expect(greetingName('Adeyemi Grace', '  ')).toBe('Adeyemi Grace');
    expect(greetingName('Adeyemi Grace', 'Okafor')).toBe('Adeyemi Grace');
    expect(greetingName('Adeyemi', 'Adeyemi')).toBe('Adeyemi');
  });
});

describe('escaping', () => {
  it('keeps typed text from being read as markup', () => {
    expect(escapeHtml('<b>Tolu</b> & Co')).toBe('&lt;b&gt;Tolu&lt;/b&gt; &amp; Co');
  });

  it('round-trips, so the plain-text half shows what was typed', () => {
    const typed = `We're short of hands & need "everyone" <here>; &lt; stays as typed`;
    expect(unescapeHtml(escapeHtml(typed))).toBe(typed);
  });
});

describe('inWords', () => {
  it('writes a small count as a word and a large one as digits', () => {
    expect(inWords(5)).toBe('five');
    expect(inWords(12)).toBe('12');
  });
});
