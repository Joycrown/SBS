'use client';

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { AppRole } from '@/lib/data/types';

export type MockPersona = 'super_admin' | 'teacher' | 'unassigned_worker';

export interface SessionState {
  persona: MockPersona;
  fullName: string;
  roles: readonly AppRole[];
  hasClassAssignment: boolean;
  className: string | null;
  schoolYearLabel: string;
  quarterLabel: string;
}

const PERSONAS: Record<MockPersona, Omit<SessionState, 'persona'>> = {
  super_admin: {
    fullName: 'Ayoade Olaniyan',
    roles: ['super_admin', 'workforce'],
    hasClassAssignment: false,
    className: null,
    schoolYearLabel: '2026/2027',
    quarterLabel: 'Quarter 1',
  },
  teacher: {
    fullName: 'Grace Adeyemi',
    roles: ['workforce'],
    hasClassAssignment: true,
    className: 'Adults A',
    schoolYearLabel: '2026/2027',
    quarterLabel: 'Quarter 1',
  },
  unassigned_worker: {
    fullName: 'Musa Danjuma',
    roles: ['workforce'],
    hasClassAssignment: false,
    className: null,
    schoolYearLabel: '2026/2027',
    quarterLabel: 'Quarter 1',
  },
};

interface SessionContextValue {
  session: SessionState;
  setPersona: (persona: MockPersona) => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (context === null) throw new Error('useSession must be used inside SessionProvider');
  return context;
}

export function SessionProvider({
  initialPersona = 'super_admin',
  children,
}: {
  initialPersona?: MockPersona;
  children: React.ReactNode;
}) {
  const [persona, setPersona] = useState<MockPersona>(initialPersona);

  const value = useMemo<SessionContextValue>(
    () => ({
      session: { persona, ...PERSONAS[persona] },
      setPersona,
    }),
    [persona],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function usePersonaLabel(): (persona: MockPersona) => string {
  return useCallback((persona: MockPersona) => {
    if (persona === 'super_admin') return 'Super Admin';
    if (persona === 'teacher') return 'Teacher — Adults A';
    return 'Worker — no class';
  }, []);
}
