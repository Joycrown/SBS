import { describe, expect, it } from 'vitest';
import { toCsv } from './csvExport';

describe('toCsv', () => {
  it('writes headers then rows', () => {
    expect(toCsv(['a', 'b'], [['1', '2']])).toBe('a,b\n1,2');
  });

  it('quotes a field containing a comma', () => {
    expect(toCsv(['name'], [['Okafor, Adebayo']])).toBe('name\n"Okafor, Adebayo"');
  });

  it('escapes an embedded quote', () => {
    expect(toCsv(['note'], [['He said "hello"']])).toBe('note\n"He said ""hello"""');
  });

  it('quotes a field containing a newline', () => {
    expect(toCsv(['address'], [['Line one\nLine two']])).toBe('address\n"Line one\nLine two"');
  });

  it('leaves ordinary fields unquoted', () => {
    expect(toCsv(['code'], [['SBS-2026-ADT-0001']])).toBe('code\nSBS-2026-ADT-0001');
  });

  it('handles an empty row set', () => {
    expect(toCsv(['a', 'b'], [])).toBe('a,b');
  });

  it('round-trips through the CSV parser', async () => {
    const { parseCsv } = await import('@/lib/domain/csv');
    const csv = toCsv(
      ['name', 'address'],
      [['Okafor, Adebayo', '12 Road, Ibadan'], ['Ada "Ace" Eze', 'Lagos']],
    );

    const parsed = parseCsv(csv);
    expect(parsed.rows[0]).toEqual(['Okafor, Adebayo', '12 Road, Ibadan']);
    expect(parsed.rows[1]).toEqual(['Ada "Ace" Eze', 'Lagos']);
  });
});
