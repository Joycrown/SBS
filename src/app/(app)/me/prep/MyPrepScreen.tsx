'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CalendarClock, Mic, Ticket } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Modal,
  Skeleton,
  useToast,
} from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import { loadFailureMessage, saveFailureMessage } from '@/lib/utils/errorMessage';
import type { PrepRoomAccess } from '@/lib/data/repository';
import { formatDate } from '@/lib/domain/calendar';
import { TODAY } from '@/lib/domain/clock';
import { sessionLiveState } from '@/lib/domain/prep';
import {
  CLAIM_BLOCK_MESSAGE,
  claimEligibility,
  daysUntilSession,
} from '@/lib/domain/passRequest';

export function MyPrepScreen() {
  const repository = useMemo(() => getRepository(), []);
  const { notify } = useToast();

  const [access, setAccess] = useState<PrepRoomAccess | null>(null);
  const [profileId, setProfileId] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isConfirming, setConfirming] = useState(false);
  const [isRequesting, setRequesting] = useState(false);
  const [isReleasing, setReleasing] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [year, session] = await Promise.all([
        repository.getActiveSchoolYear(),
        repository.getSessionUser(),
      ]);
      if (year === null) throw new Error('No active school year');
      if (session === null) throw new Error('Not signed in');

      const next = await repository.getNextPrepSession(year.id, TODAY);
      if (next === null) throw new Error('No prep sessions this year');

      setProfileId(session.profile.id);
      setAccess(await repository.getPrepRoomAccess(session.profile.id, next.id));
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'the prep class'));
    }
  }, [repository]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<Mic className="h-5 w-5" />}
          title="Could not load the prep class"
          description={loadError}
          action={<Button onClick={() => void load()}>Try again</Button>}
        />
      </Card>
    );
  }

  if (access === null) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  const eligibility = claimEligibility({
    isAlwaysRemote: access.standing.isExempt,
    remaining: access.standing.remaining,
    alreadyClaimed: access.request !== null,
    isCombinedSession: access.session.mode === 'combined',
  });

  const live = sessionLiveState(access.session);
  const daysLeft = daysUntilSession(access.session.sessionDate, TODAY);
  // Their own claim can be given back; a Super Admin's grant is not theirs to remove.
  const canRelease = access.request?.consumedAllowance === true && access.attendance === null;

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="label-micro">Next Thursday</p>
            <p className="text-lg font-bold text-slate-900">
              {formatDate(access.session.sessionDate)}
            </p>
            {access.session.durationMinutes === null ? null : (
              <p className="mt-0.5 text-xs text-slate-500">
                Scheduled for about {access.session.durationMinutes} minutes
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {/* Stated before they open the room, so a worker knows whether to expect a class. */}
            {live === 'live' ? (
              <Badge tone="success">In progress</Badge>
            ) : live === 'ended' ? (
              <Badge tone="neutral">Ended</Badge>
            ) : (
              <Badge tone="neutral">Not started</Badge>
            )}
            {access.session.mode === 'combined' ? (
              <Badge tone="primary">Whole workforce online</Badge>
            ) : null}
          </div>
        </div>

        {access.canJoin ? (
          <>
            <Link
              href="/me/prep/room"
              className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <Mic aria-hidden className="h-4 w-4" />
              {live === 'live' ? 'Join the class' : 'Open the room'}
            </Link>
            {live === 'not_started' ? (
              <p className="mt-2 text-xs text-slate-500">
                The class has not been started yet. You can open the room and wait.
              </p>
            ) : null}
          </>
        ) : null}
      </Card>

      <Card className="p-4">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-subtle text-primary">
            <Ticket aria-hidden className="h-4 w-4" />
          </span>
          <p className="label-micro">Your online Thursdays</p>
        </div>

        {access.standing.isExempt ? (
          <p className="mt-2 text-sm text-slate-600">
            You are approved to attend online every week, so you never need to use one.
          </p>
        ) : (
          <>
            <p className="mt-2 text-xl font-bold text-slate-900">
              {access.standing.remaining}
              <span className="text-sm font-medium text-slate-400">
                {' '}
                of {access.standing.allowance} left
              </span>
            </p>

            {eligibility.canClaim ? (
              <>
                {/* No deadline: these are the worker's own to use, so there is nothing to approve
                    and nothing to close. */}
                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                  <CalendarClock aria-hidden className="h-3.5 w-3.5" />
                  {daysLeft <= 0 ? 'This Thursday' : `In ${daysLeft} days`} — no approval needed
                </p>
                <Button className="mt-3" fullWidth onClick={() => setConfirming(true)}>
                  Attend online this Thursday
                </Button>
              </>
            ) : (
              <p className="mt-2 flex items-start gap-1.5 text-sm text-slate-600">
                <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                {CLAIM_BLOCK_MESSAGE[eligibility.block ?? 'no_passes']}
              </p>
            )}
          </>
        )}
      </Card>

      {access.request === null ? null : (
        <Card>
          <CardHeader
            title="Attending online this Thursday"
            subtitle={
              access.request.consumedAllowance
                ? 'Using one of your own'
                : 'Opened for you by a Super Admin'
            }
            action={<Badge tone="success">Confirmed</Badge>}
          />
          <div className="px-4 pb-4">
            {access.request.consumedAllowance ? (
              <p className="text-xs text-slate-500">
                This one is spent whether or not you attend, so join if you can.
              </p>
            ) : (
              <p className="text-xs text-slate-500">
                This does not use one of your own.
              </p>
            )}

            {canRelease ? (
              <Button
                className="mt-3"
                variant="outline"
                size="sm"
                isLoading={isReleasing}
                onClick={() => {
                  setReleasing(true);
                  void repository
                    .releaseOnlineThursday(access.session.id, profileId)
                    .then(() => {
                      notify('success', 'Given back. You are expected on site.');
                      return load();
                    })
                    .catch((error: unknown) =>
                      notify('error', saveFailureMessage(error, 'give that Thursday back')),
                    )
                    .finally(() => setReleasing(false));
                }}
              >
                Give it back — I will attend on site
              </Button>
            ) : null}
          </div>
        </Card>
      )}

      <Modal
        isOpen={isConfirming}
        onClose={() => setConfirming(false)}
        title="Attend online this Thursday?"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              isLoading={isRequesting}
              onClick={() => {
                setRequesting(true);
                void repository
                  .claimOnlineThursday(access.session.id, profileId)
                  .then(() => {
                    notify('success', 'You are set to attend online this Thursday');
                    setConfirming(false);
                    return load();
                  })
                  .catch((error: unknown) =>
                    notify('error', saveFailureMessage(error, 'set that up')),
                  )
                  .finally(() => setRequesting(false));
              }}
            >
              Yes, use one
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-sm text-slate-600">
          <p>
            This leaves you {Math.max(0, access.standing.remaining - 1)} of{' '}
            {access.standing.allowance} for the rest of the school year.
          </p>
          {/* Stated before confirming, not after: it is spent whether or not they attend. */}
          <p className="rounded-xl bg-warning-subtle px-3 py-2 text-xs text-amber-800">
            This one is used whether or not you attend. You can give it back beforehand if your plans
            change.
          </p>
        </div>
      </Modal>
    </div>
  );
}
