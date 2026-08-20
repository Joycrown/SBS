import { describe, expect, it } from 'vitest';
import { normaliseHeader, parseCsv } from './csv';

describe('parseCsv', () => {
  it('splits a simple file into headers and rows', () => {
    const result = parseCsv('a,b\n1,2\n3,4');

    expect(result.headers).toEqual(['a', 'b']);
    expect(result.rows).toEqual([
      ['1', '2'],
      ['3', '4'],
    ]);
  });

  it('keeps a quoted comma inside one field', () => {
    const result = parseCsv('name,address\n"Okafor, Adebayo","12 Church Road, Ibadan"');

    expect(result.rows[0]).toEqual(['Okafor, Adebayo', '12 Church Road, Ibadan']);
  });

  it('unescapes a doubled quote', () => {
    expect(parseCsv('name\n"He said ""hello"""').rows[0]).toEqual(['He said "hello"']);
  });

  it('keeps a newline inside a quoted field', () => {
    const result = parseCsv('name,address\n"Ade","Line one\nLine two"');

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.[1]).toBe('Line one\nLine two');
  });

  it('strips a byte order mark from the first header', () => {
    expect(parseCsv('﻿full_name,gender\nAde,male').headers).toEqual(['full_name', 'gender']);
  });

  it('handles CRLF line endings', () => {
    expect(parseCsv('a,b\r\n1,2\r\n').rows).toEqual([['1', '2']]);
  });

  it('drops trailing empty rows', () => {
    expect(parseCsv('a,b\n1,2\n\n\n').rows).toEqual([['1', '2']]);
  });

  it('keeps empty fields within a populated row', () => {
    expect(parseCsv('a,b,c\n1,,3').rows[0]).toEqual(['1', '', '3']);
  });

  it('returns no rows for an empty file', () => {
    expect(parseCsv('')).toEqual({ headers: [], rows: [] });
  });

  it('returns headers but no rows for a header-only file', () => {
    expect(parseCsv('a,b')).toEqual({ headers: ['a', 'b'], rows: [] });
  });
});

describe('normaliseHeader', () => {
  it('lowercases and underscores separators', () => {
    expect(normaliseHeader('  Full Name ')).toBe('full_name');
    expect(normaliseHeader('Guardian-Phone')).toBe('guardian_phone');
  });
});
