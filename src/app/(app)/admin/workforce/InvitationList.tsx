'use client';

import { useState } from 'react';
import { Mail, MailCheck, MailWarning, Send } from 'lucide-react';
import { Badge, Button, Card, CardHeader, EmptyState, type BadgeTone } from '@/components/ui';
import type { InvitationRow } from '@/lib/data/repository';
import { formatDate } from '@/lib/domain/calendar';
import {
  byUrgency,
  INVITATION_STATE_LABEL,
  invitationState,
  needsResend,
  type InvitationState,
} from '@/lib/domain/invitations';

/** How many to show before asking, so a large import does not bury the rest of the screen. */
const FIRST_PAGE = 10;

const TONE: Record<InvitationState, BadgeTone> = {
  signed_in: 'success',
  pending: 'warning',
  expired: 'danger',
  revoked: 'neutral',
};

/**
 * Everyone invited who has not signed in yet, expired first.
 *
 * Only them: someone who has signed in needs nothing from this list, and listing them alongside
 * buried the few who did. Each row offers the two fixes an invitation needs — sending it again,
 * and correcting the address it went to.
 */
export function InvitationList({
  rows,
  onResend,
  onResendAll,
  onChangeEmail,
}: {
  rows: readonly InvitationRow[];
  onResend: (row: InvitationRow) => Promise<void>;
  /** Everyone outstanding at once, for after an import whose letters did not all go out. */
  onResendAll: (rows: InvitationRow[]) => Promise<void>;
  onChangeEmail: (row: InvitationRow) => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isResendingAll, setResendingAll] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const now = new Date();
  const outstanding = rows
    .map((row) => ({ row, state: invitationState(row.invitation, now) }))
    .filter((entry) => needsResend(entry.state))
    .sort(
      (a, b) =>
        byUrgency(a.state, b.state) || a.row.profile.fullName.localeCompare(b.row.profile.fullName),
    );
  const expired = outstanding.filter((entry) => entry.state === 'expired').length;
  const shown = showAll ? outstanding : outstanding.slice(0, FIRST_PAGE);

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Invitations"
        subtitle={
          outstanding.length === 0
            ? rows.length === 0
              ? 'None sent yet'
              : 'Everyone invited has signed in'
            : `${outstanding.length} not signed in yet${expired === 0 ? '' : ` · ${expired} expired`}`
        }
        action={
          outstanding.length < 2 ? undefined : (
            <Button
              variant="secondary"
              size="sm"
              className="shrink-0"
              isLoading={isResendingAll}
              onClick={() => {
                setResendingAll(true);
                void onResendAll(outstanding.map((entry) => entry.row)).finally(() =>
                  setResendingAll(false),
                );
              }}
            >
              <Send aria-hidden className="h-3.5 w-3.5" />
              Resend to all {outstanding.length}
            </Button>
          )
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          icon={<MailWarning className="h-5 w-5" />}
          title="No invitations yet"
          description="Add or import workers and their invitations appear here."
        />
      ) : outstanding.length === 0 ? (
        <EmptyState
          icon={<MailCheck className="h-5 w-5" />}
          title="Nothing to chase"
          description="Everyone who was invited has signed in."
        />
      ) : (
        <>
          <ul className="divide-y divide-slate-100">
            {shown.map(({ row, state }) => (
              <li
                key={row.invitation.id}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {row.profile.fullName}
                    </p>
                    <Badge tone={TONE[state]}>{INVITATION_STATE_LABEL[state]}</Badge>
                  </div>
                  <p className="truncate text-xs text-slate-500">
                    {row.profile.email}
                    {' · '}
                    {state === 'expired'
                      ? `expired ${formatDate(row.invitation.expiresAt.slice(0, 10))}`
                      : `expires ${formatDate(row.invitation.expiresAt.slice(0, 10))}`}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onChangeEmail(row)}
                    aria-label={`Change email for ${row.profile.fullName}`}
                  >
                    <Mail aria-hidden className="h-3.5 w-3.5" />
                    Change email
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    isLoading={busyId === row.invitation.id}
                    aria-label={`Resend invitation to ${row.profile.fullName}`}
                    onClick={() => {
                      setBusyId(row.invitation.id);
                      void onResend(row).finally(() => setBusyId(null));
                    }}
                  >
                    <Send aria-hidden className="h-3.5 w-3.5" />
                    Resend
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          {outstanding.length > FIRST_PAGE ? (
            <div className="border-t border-slate-100 p-3 text-center">
              <Button variant="ghost" size="sm" onClick={() => setShowAll(!showAll)}>
                {showAll ? 'Show fewer' : `Show all ${outstanding.length}`}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
}
