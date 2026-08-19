import { describe, expect, it } from 'vitest';
import { studentCode } from './studentCode';

describe('studentCode', () => {
  it('formats a code with the category segment and a padded sequence', () => {
    expect(studentCode('children', 2026, 142)).toBe('SBS-2026-CHD-0142');
    expect(studentCode('adults', 2026, 1)).toBe('SBS-2026-ADT-0001');
    expect(studentCode('youths', 2026, 87)).toBe('SBS-2026-YTH-0087');
    expect(studentCode('teenagers', 2027, 1000)).toBe('SBS-2027-TEN-1000');
  });

  it('does not truncate sequences beyond the padding width', () => {
    expect(studentCode('adults', 2026, 12345)).toBe('SBS-2026-ADT-12345');
  });

  it('gives every category a distinct segment', () => {
    const segments = (['adults', 'youths', 'teenagers', 'children'] as const).map(
      (code) => studentCode(code, 2026, 1).split('-')[2],
    );

    expect(new Set(segments).size).toBe(4);
  });
});
