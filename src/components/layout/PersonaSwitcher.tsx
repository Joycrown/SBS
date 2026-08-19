'use client';

import { FlaskConical } from 'lucide-react';
import { Select } from '@/components/ui';
import { useSession, usePersonaLabel, type MockPersona } from './SessionProvider';

const PERSONAS: readonly MockPersona[] = ['super_admin', 'teacher', 'unassigned_worker'];

/** Development affordance for walking each role's shell. Never rendered in production. */
export function PersonaSwitcher() {
  const { session, setPersona } = useSession();
  const label = usePersonaLabel();

  if (process.env.NODE_ENV === 'production') return null;

  return (
    <label className="flex items-center gap-2 rounded-xl border border-dashed border-warning/60 bg-warning-subtle px-2.5 py-1.5">
      <FlaskConical aria-hidden className="h-4 w-4 shrink-0 text-amber-600" />
      <span className="sr-only">Development role</span>
      <Select
        aria-label="Development role"
        value={session.persona}
        onChange={(event) => setPersona(event.target.value as MockPersona)}
        className="h-8 w-auto border-0 bg-transparent px-1 py-0 text-xs font-semibold text-amber-800 focus:ring-0"
      >
        {PERSONAS.map((persona) => (
          <option key={persona} value={persona}>
            {label(persona)}
          </option>
        ))}
      </Select>
    </label>
  );
}
