'use client';

import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { Button, Card, Field, Input } from '@/components/ui';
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
    // Clicking the button also blurs the field, so both handlers fire for one intent. Without this
    // the second call would issue a redundant write while the first was still in flight.
    if (state === 'saving') return;

    const parsed = parseOffering(draft);
    if (parsed.error !== null) {
      setError(parsed.error);
      return;
    }

    setError(null);
    if (parsed.amount === amount) {
      setState('clean');
      return;
    }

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

  // Compared as text against what is stored, so "400" and "400.00" do not read as a pending change.
  const parsedDraft = parseOffering(draft);
  const isDirty = parsedDraft.error === null && parsedDraft.amount !== amount;
  const isRecorded = amount !== null;

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <Field
          label="Class offering"
          hint={error === null ? 'Recorded once for this Sunday' : undefined}
          error={error ?? undefined}
          className="min-w-[10rem] flex-1"
        >
          <Input
            inputMode="decimal"
            placeholder="0.00"
            value={draft}
            disabled={isReadOnly || state === 'saving'}
            onChange={(event) => {
              setDraft(event.target.value);
              setError(null);
              setState('clean');
            }}
            // Kept alongside the button: someone who tabs away expects the amount to be kept, and
            // losing it because they never pressed Save would be worse than saving twice.
            onBlur={() => void commit()}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              void commit();
            }}
          />
        </Field>

        <div className="pb-1 text-right">
          <p className="label-micro">Recorded</p>
          <p className="mt-1 flex items-center justify-end gap-1.5 text-sm font-bold text-primary">
            {state === 'saved' && !isDirty ? (
              <Check aria-hidden className="h-3.5 w-3.5 text-success" />
            ) : null}
            {formatNaira(amount)}
          </p>
        </div>

        {/*
         * An explicit action, not just save-on-blur. On a phone, dismissing the keyboard does not
         * always blur the field, so the amount could sit on screen looking entered while nothing had
         * been written. Offering is counted money recorded once a week — it needs a deliberate act
         * with a visible result, rather than a side effect of tapping elsewhere.
         */}
        {isReadOnly ? null : (
          <Button
            className="w-full sm:w-auto"
            variant={isDirty ? 'primary' : 'outline'}
            disabled={!isDirty}
            isLoading={state === 'saving'}
            onClick={() => void commit()}
          >
            {isRecorded ? 'Update offering' : 'Record offering'}
          </Button>
        )}
      </div>
    </Card>
  );
}
