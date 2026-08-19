import { describe, expect, it } from 'vitest';
import { DEMO_ACCOUNTS, personaForPhone } from './mockSession';

describe('personaForPhone', () => {
  it('maps each demo number to its persona', () => {
    expect(personaForPhone('08030000001')).toBe('super_admin');
    expect(personaForPhone('08030000002')).toBe('teacher');
    expect(personaForPhone('08030000003')).toBe('unassigned_worker');
  });

  it('matches regardless of formatting', () => {
    expect(personaForPhone('0803 000 0002')).toBe('teacher');
    expect(personaForPhone('+234 803 000 0002')).toBe('teacher');
  });

  it('returns null for an unknown number so sign-in can fail', () => {
    expect(personaForPhone('08099999999')).toBeNull();
  });
});

describe('DEMO_ACCOUNTS', () => {
  it('lists a resolvable persona for every advertised account', () => {
    for (const account of DEMO_ACCOUNTS) {
      expect(personaForPhone(account.phone)).not.toBeNull();
    }
  });

  it('covers all three personas', () => {
    const personas = DEMO_ACCOUNTS.map((a) => personaForPhone(a.phone));
    expect(new Set(personas).size).toBe(3);
  });
});
