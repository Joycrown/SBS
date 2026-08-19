import { normalisePhone } from '@/lib/domain/credentials';

export type MockPersona = 'super_admin' | 'teacher' | 'unassigned_worker';

const STORAGE_KEY = 'sbs.mock-session';

/**
 * Demo sign-in until Supabase Auth lands in SBS-80. Any password is accepted; the phone number
 * decides which persona you land as, so every role is reachable without seeded credentials.
 */
const PHONE_TO_PERSONA: Record<string, MockPersona> = {
  '08030000001': 'super_admin',
  '08030000002': 'teacher',
  '08030000003': 'unassigned_worker',
};

export function personaForPhone(phone: string): MockPersona | null {
  return PHONE_TO_PERSONA[normalisePhone(phone)] ?? null;
}

/** Returns null when the number matches no demo account, so the failure path is reachable. */
export function attemptSignIn(phone: string): MockPersona | null {
  const persona = personaForPhone(phone);
  if (persona === null) return null;

  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, persona);
  }

  return persona;
}

export function signOut(): void {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(STORAGE_KEY);
  }
}

export function storedPersona(): MockPersona | null {
  if (typeof window === 'undefined') return null;

  const value = window.localStorage.getItem(STORAGE_KEY);
  if (value === 'super_admin' || value === 'teacher' || value === 'unassigned_worker') {
    return value;
  }
  return null;
}

export const DEMO_ACCOUNTS: ReadonlyArray<{ phone: string; label: string }> = [
  { phone: '0803 000 0001', label: 'Super Admin' },
  { phone: '0803 000 0002', label: 'Teacher — Adults A' },
  { phone: '0803 000 0003', label: 'Worker — no class' },
];
