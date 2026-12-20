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
import { formatDate, weekdayName } from '@/lib/domain/calendar';
import { TODAY } from '@/lib/domain/clock';
import { sessionLiveState } from '@/lib/domain/prep';
import {
  daysUntilSession,
  GRANT_CUTOFF_HOUR_LAGOS,
  isPastGrantCutoff,
  REQUEST_BLOCK_MESSAGE,
  requestEligibility,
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

  const isPending = access.request?.status === 'requested';
  const isApproved =
    access.request?.status === 'granted' || access.request?.status === 'consumed';

  const eligibility = requestEligibility({
    isAlwaysRemote: access.standing.isExempt,
    alreadyRequested: isPending,
    alreadyApproved: isApproved,
    isCombinedSession: access.session.mode === 'combined',
    isPastCutoff: isPastGrantCutoff(access.session.sessionDate),
  });

  const live = sessionLiveState(access.session);
  const daysLeft = daysUntilSession(access.session.sessionDate, TODAY);
  // A pending request is theirs to withdraw. Once approved it was decided by someone else, and
  // once they have attended on it the record explains why they were in the room.
  const canRelease = isPending && access.attendance === null;

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            {/* "Prep class", not "Thursday": a Super Admin can add an online class on another day,
                so the weekday is spelled out with the date. */}
            <p className="label-micro">Next prep class</p>
            <p className="text-lg font-bold text-slate-900">
              {weekdayName(access.session.sessionDate)} {formatDate(access.session.sessionDate)}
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

        {access.session.mode === 'combined' ? (
          <p className="mt-3 text-sm text-slate-600">
            Everyone attends this class online, from the prep room. It does not use one of your
            online Thursdays.
          </p>
        ) : null}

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

            {eligibility.canRequest ? (
              <>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                  <CalendarClock aria-hidden className="h-3.5 w-3.5" />
                  {daysLeft <= 0 ? 'Today' : `In ${daysLeft} days`} — a Super Admin approves
                  by {GRANT_CUTOFF_HOUR_LAGOS}:00 on the day
                </p>
                {/* Said plainly when they have none left: the request is still worth making, but it
                    depends on a Super Admin opening an extra rather than on their own allowance. */}
                {access.standing.remaining <= 0 ? (
                  <p className="mt-1.5 text-xs text-amber-800">
                    You have used all of your own, so this asks for an extra. A Super Admin may open
                    one, and each can open two a week.
                  </p>
                ) : null}
                <Button className="mt-3" fullWidth onClick={() => setConfirming(true)}>
                  Request to attend online
                </Button>
              </>
            ) : (
              <p className="mt-2 flex items-start gap-1.5 text-sm text-slate-600">
                <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                {REQUEST_BLOCK_MESSAGE[eligibility.block ?? 'already_requested']}
              </p>
            )}
          </>
        )}
      </Card>

      {access.request === null ? null : (
        <Card>
          {/* Pending and approved are said differently. A request awaiting a decision grants no
              access to the room, and calling it "Confirmed" would have someone expect to get in. */}
          <CardHeader
            title={
              isPending
                ? 'Requested for this Thursday'
                : 'Attending online this Thursday'
            }
            subtitle={
              isPending
                ? 'Waiting for a Super Admin to approve'
                : access.request.consumedAllowance
                  ? 'Using one of your own'
                  : 'Opened for you by a Super Admin'
            }
            action={
              isPending ? (
                <Badge tone="warning">Pending</Badge>
              ) : (
                <Badge tone="success">Approved</Badge>
              )
            }
          />
          <div className="px-4 pb-4">
            {isPending ? (
              <p className="text-xs text-slate-500">
                Nothing is reserved yet, and you cannot join the room until this is approved. Plan to
                attend on site unless you hear otherwise.
              </p>
            ) : access.request.consumedAllowance ? (
              <p className="text-xs text-slate-500">
                This one is spent whether or not you attend, so join if you can.
              </p>
            ) : (
              <p className="text-xs text-slate-500">This does not use one of your own.</p>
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
                      notify('success', 'Request withdrawn. You are expected on site.');
                      return load();
                    })
                    .catch((error: unknown) =>
                      notify('error', saveFailureMessage(error, 'withdraw that request')),
                    )
                    .finally(() => setReleasing(false));
                }}
              >
                Withdraw — I will attend on site
              </Button>
            ) : null}
          </div>
        </Card>
      )}

      <Modal
        isOpen={isConfirming}
        onClose={() => setConfirming(false)}
        title="Request to attend online?"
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
                  .requestOnlineThursday(access.session.id, profileId)
                  .then(() => {
                    notify('success', 'Requested. A Super Admin will approve or decline it.');
                    setConfirming(false);
                    return load();
                  })
                  .catch((error: unknown) =>
                    notify('error', saveFailureMessage(error, 'send that request')),
                  )
                  .finally(() => setRequesting(false));
              }}
            >
              Send request
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-sm text-slate-600">
          {access.standing.remaining > 0 ? (
            <p>
              If approved, this leaves you {Math.max(0, access.standing.remaining - 1)} of{' '}
              {access.standing.allowance} for the rest of the school year.
            </p>
          ) : (
            <p>
              You have used all {access.standing.allowance} of your own, so this asks a Super Admin
              to open an extra Thursday for you.
            </p>
          )}
          {/* Nothing is spent by asking. Saying otherwise would discourage a request that costs
              them nothing until someone decides on it. */}
          <p className="rounded-xl bg-warning-subtle px-3 py-2 text-xs text-amber-800">
            Nothing is used until a Super Admin approves it, and you cannot join the room before
            then. Approvals close at {GRANT_CUTOFF_HOUR_LAGOS}:00 on the day.
          </p>
        </div>
      </Modal>
    </div>
  );
}
