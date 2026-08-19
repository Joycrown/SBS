'use client';

import { useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { Card, Field, Input } from '@/components/ui';
import { formatNaira, parseOffering } from '@/lib/domain/register';

export interface OfferingCardProps {
  amount: number | null;
  isReadOnly: boolean;
  onSave: (amount: number | null) => Promise<void>;
}

export function OfferingCard({ amount, isReadOnly, onSave }: OfferingCardProps) {
  const [draft, setDraft] = useState(amount === null ? '' : String(amount));
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<'clean' | 'saving' | 'saved'>('clean');

  useEffect(() => {
    setDraft(amount === null ? '' : String(amount));
  }, [amount]);

  async function commit(): Promise<void> {
    const parsed = parseOffering(draft);
    if (parsed.error !== null) {
      setError(parsed.error);
      return;
    }

    setError(null);
    if (parsed.amount === amount) return;

    setState('saving');
    try {
      await onSave(parsed.amount);
      setDraft(parsed.amount === null ? '' : String(parsed.amount));
      setState('saved');
    } catch {
      setError('Could not save the offering. Try again.');
      setState('clean');
    }
  }

  return (
    <Card className="p-4">
      <div className="flex items-end justify-between gap-4">
        <Field
          label="Class offering"
          hint={error === null ? 'Recorded once for this Sunday' : undefined}
          error={error ?? undefined}
          className="flex-1"
        >
          <Input
            inputMode="decimal"
            placeholder="0.00"
            value={draft}
            disabled={isReadOnly}
            onChange={(event) => {
              setDraft(event.target.value);
              setError(null);
              setState('clean');
            }}
            onBlur={() => void commit()}
          />
        </Field>

        <div className="pb-1 text-right">
          <p className="label-micro">Recorded</p>
          <p className="mt-1 flex items-center justify-end gap-1.5 text-sm font-bold text-primary">
            {state === 'saving' ? (
              <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin text-slate-400" />
            ) : null}
            {state === 'saved' ? <Check aria-hidden className="h-3.5 w-3.5 text-success" /> : null}
            {formatNaira(amount)}
          </p>
        </div>
      </div>
    </Card>
  );
}
