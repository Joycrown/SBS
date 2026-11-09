'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Inbox, X } from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Modal,
  Skeleton,
  Textarea,
  useToast,
} from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import type { PassRequest } from '@/lib/data/types';
import type { Profile } from '@/lib/data/types';
import { formatDate } from '@/lib/domain/calendar';
import { TODAY } from '@/lib/domain/clock';
import {
  APPROVAL_BLOCK_MESSAGE,
  approvalEligibility,
  GRANT_CUTOFF_HOUR_LAGOS,
  isPastGrantCutoff,
} from '@/lib/domain/passRequest';
import { notifyPassDecision } from '@/lib/email/client';
import { loadFailureMessage, saveFailureMessage } from '@/lib/utils/errorMessage';

interface PendingRow {
  request: PassRequest;
  profile: Profile;
  remaining: number;
}

/**
 * Requests waiting on a decision for the next Thursday.
 *
 * A queue rather than a control on each worker's card: pending requests are the thing a Super Admin
 * needs to find, and hunting for them one profile at a time means the ones nobody thought to check
 * are silently declined by the cutoff passing.
 */
export interface PassRequestQueueProps {
  schoolYearId: string;
  /**
   * Renders an empty state instead of nothing when no requests are waiting.
   *
   * False on the Attendance screen, where an empty card would sit between an administrator and the
   * register every day of the week. True on the Pass requests page, where a blank screen would read
   * as a failure to load.
   */
  showWhenEmpty?: boolean;
}

export function PassRequestQueue({ schoolYearId, showWhenEmpty = false }: PassRequestQueueProps) {
  const repository = useMemo(() => getRepository(), []);
  const { notify } = useToast();

  const [rows, setRows] = useState<PendingRow[] | null>(null);
  const [sessionDate, setSessionDate] = useState<string | null>(null);
  const [adminId, setAdminId] = useState<string | null>(null);
  const [extrasByMe, setExtrasByMe] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  /** The request being declined, held while its optional reason is asked for. */
  const [declining, setDeclining] = useState<PendingRow | null>(null);
  const [reason, setReason] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (schoolYearId === '') return;
    setLoadError(null);

    try {
      const [session, me] = await Promise.all([
        repository.getNextPrepSession(schoolYearId, TODAY),
        repository.getSessionUser(),
      ]);

      if (session === null || me === null) {
        setRows([]);
        return;
      }

      setSessionDate(session.sessionDate);
      setAdminId(me.profile.id);

      const [pending, mine] = await Promise.all([
        // The year it is held under, so the allowances load alongside the requests.
        repository.listPendingPassRequests(session.id, schoolYearId),
        repository.countAdminGrants(session.id, me.profile.id),
      ]);

      setRows(pending);
      setExtrasByMe(mine);
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'pass requests'));
    }
  }, [repository, schoolYearId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Still loading. Only worth a skeleton where the screen is otherwise blank; as a panel it simply
  // appears once there is something to show.
  if (loadError === null && rows === null) {
    return showWhenEmpty ? <Skeleton className="h-40 w-full" /> : null;
  }

  // Nothing waiting is the normal state, so as a panel this stays out of the way rather than showing
  // an empty card above the register every day of the week.
  if (loadError === null && rows !== null && rows.length === 0) {
    if (!showWhenEmpty) return null;

    return (
      <Card>
        <EmptyState
          icon={<Inbox className="h-5 w-5" />}
          title="No requests waiting"
          description={
            sessionDate === null
              ? 'Nobody has asked to attend prep online.'
              : `Nobody has asked to attend ${formatDate(sessionDate)} online yet.`
          }
        />
      </Card>
    );
  }

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<Inbox className="h-5 w-5" />}
          title="Could not load pass requests"
          description={loadError}
          action={<Button onClick={() => void load()}>Try again</Button>}
        />
      </Card>
    );
  }

  const pastCutoff = sessionDate === null ? true : isPastGrantCutoff(sessionDate);

  async function decide(row: PendingRow, approve: boolean, reason?: string): Promise<void> {
    if (adminId === null) return;
    setBusyId(row.request.id);

    try {
      if (approve) {
        await repository.approvePassRequest(row.request.id, adminId);
      } else {
        await repository.declinePassRequest(row.request.id);
      }

      const decided = approve
        ? `${row.profile.fullName} may attend online this Thursday`
        : `${row.profile.fullName}'s request was declined`;

      notify(approve ? 'success' : 'info', decided);

      /*
       * The letter goes out in the background, deliberately not awaited.
       *
       * The decision is already saved by this point, so the outcome is settled whatever the mail
       * does. Waiting on Resend held the row spinning and the queue stale for a round trip to an
       * external service — on every click, for something the administrator cannot act on.
       *
       * A failure is still surfaced, just late: a follow-up toast rather than a blocked button. It
       * must never be worded as though the decision had not taken, or someone would decide again
       * and open a second Thursday.
       */
      void notifyPassDecision({
        profileId: row.profile.id,
        prepSessionId: row.request.prepSessionId,
        approved: approve,
        reason: reason ?? null,
      }).then((delivery) => {
        if (delivery === 'sent') return;
        notify('info', `${row.profile.fullName} could not be emailed. Their decision still stands.`);
      });

      await load();
    } catch (error) {
      notify(
        'error',
        saveFailureMessage(error, approve ? 'approve that request' : 'decline that request'),
      );
    } finally {
      setBusyId(null);
      setDeclining(null);
    }
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Online prep requests"
        subtitle={
          sessionDate === null
            ? 'Waiting for a decision'
            : `For ${formatDate(sessionDate)} · approvals close at ${GRANT_CUTOFF_HOUR_LAGOS}:00`
        }
        action={<Badge tone="warning">{rows?.length ?? 0} waiting</Badge>}
      />

      <ul className="divide-y divide-slate-100 border-t border-slate-100">
        {(rows ?? []).map((row) => {
          const eligibility = approvalEligibility({
            extrasByThisAdmin: extrasByMe,
            isDecided: row.request.status !== 'requested',
            workerRemaining: row.remaining,
            isPastCutoff: pastCutoff,
          });

          return (
            <li key={row.request.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Avatar fullName={row.profile.fullName} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {row.profile.fullName}
                    </p>
                    {/* Which kind of approval this is, because they cost differently: one spends
                        the worker's own allowance, the other spends the administrator's. */}
                    <p className="truncate text-xs text-slate-500">
                      {eligibility.isExtra
                        ? 'None of their own left — this opens an extra'
                        : `${row.remaining} of their own left`}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    isLoading={busyId === row.request.id}
                    onClick={() => {
                      setReason('');
                      setDeclining(row);
                    }}
                  >
                    <X aria-hidden className="h-3.5 w-3.5" />
                    Decline
                  </Button>
                  <Button
                    size="sm"
                    disabled={!eligibility.canApprove}
                    isLoading={busyId === row.request.id}
                    onClick={() => void decide(row, true)}
                  >
                    <Check aria-hidden className="h-3.5 w-3.5" />
                    Approve
                  </Button>
                </div>
              </div>

              {eligibility.canApprove || eligibility.block === null ? null : (
                <p className="mt-1.5 text-xs text-amber-800 sm:pl-11">
                  {APPROVAL_BLOCK_MESSAGE[eligibility.block]}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      {/* The administrator's own remaining extras, so the cap is visible before it is hit. */}
      <p className="border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">
        You have opened {extrasByMe} extra {extrasByMe === 1 ? 'Thursday' : 'Thursdays'} for this
        session. Approving a pass someone already owns does not count against that.
      </p>

      {/*
        A decline is a person's decision, so it may carry a sentence of explanation. Optional
        rather than required: an administrator working through a queue should not have to invent
        wording, and a compulsory field mostly produces "no" typed twice.
      */}
      <Modal
        isOpen={declining !== null}
        onClose={() => setDeclining(null)}
        title="Decline this request?"
        {...(declining === null
          ? {}
          : {
              description: `${declining.profile.fullName} will be told they are expected in person.`,
            })}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setDeclining(null)}>
              Cancel
            </Button>
            <Button
              variant="dangerSolid"
              size="sm"
              isLoading={declining !== null && busyId === declining.request.id}
              onClick={() => {
                if (declining !== null) void decide(declining, false, reason);
              }}
            >
              Decline
            </Button>
          </>
        }
      >
        <Field label="Reason" hint="Optional. Included in the email they receive.">
          <Textarea
            rows={2}
            value={reason}
            placeholder="We need everyone in the room this week."
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
      </Modal>
    </Card>
  );
}
