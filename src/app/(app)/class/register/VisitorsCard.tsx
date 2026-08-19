'use client';

import { useState } from 'react';
import { UserPlus, UserRoundPlus } from 'lucide-react';
import { Badge, Button, Card, CardHeader, EmptyState } from '@/components/ui';
import type { Visitor } from '@/lib/data/types';

export interface VisitorsCardProps {
  visitors: readonly Visitor[];
  /** Total visits per person across the year, keyed the same way the repository groups them. */
  visitCounts: ReadonlyMap<string, number>;
  isReadOnly: boolean;
  onAdd: () => void;
  onConvert: (visitor: Visitor) => Promise<void>;
}

export function visitorKey(visitor: Visitor): string {
  return visitor.phone ?? visitor.fullName.trim().toLowerCase();
}

export function VisitorsCard({
  visitors,
  visitCounts,
  isReadOnly,
  onAdd,
  onConvert,
}: VisitorsCardProps) {
  const [convertingId, setConvertingId] = useState<string | null>(null);

  return (
    <Card>
      <CardHeader
        title="Visitors"
        subtitle={visitors.length === 0 ? 'None this Sunday' : `${visitors.length} this Sunday`}
        action={
          isReadOnly ? undefined : (
            <Button size="sm" variant="secondary" onClick={onAdd}>
              <UserPlus aria-hidden className="h-4 w-4" />
              Add
            </Button>
          )
        }
      />

      {visitors.length === 0 ? (
        <EmptyState
          icon={<UserRoundPlus className="h-5 w-5" />}
          title="No visitors recorded"
          description="Capture a first-time guest so their details are not lost."
        />
      ) : (
        <ul className="divide-y divide-slate-100">
          {visitors.map((visitor) => {
            const visits = visitCounts.get(visitorKey(visitor)) ?? visitor.visitNumber;
            const isConverted = visitor.convertedStudentId !== null;
            const canConvert = !isConverted && visits >= 3 && !isReadOnly;

            return (
              <li key={visitor.id} className="px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {visitor.fullName}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {visitor.phone ?? 'No phone'}
                      {visitor.heardFrom === null ? '' : ` · ${visitor.heardFrom}`}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {isConverted ? (
                      <Badge tone="success">Enrolled</Badge>
                    ) : (
                      <Badge tone={visits >= 3 ? 'primary' : 'neutral'}>Visit {visits}</Badge>
                    )}
                  </div>
                </div>

                {canConvert ? (
                  <Button
                    size="sm"
                    className="mt-2.5"
                    isLoading={convertingId === visitor.id}
                    onClick={() => {
                      setConvertingId(visitor.id);
                      void onConvert(visitor).finally(() => setConvertingId(null));
                    }}
                  >
                    <UserRoundPlus aria-hidden className="h-4 w-4" />
                    Convert to student
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
