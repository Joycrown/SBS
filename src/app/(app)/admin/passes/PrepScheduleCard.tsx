'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarPlus, Globe, Trash2, Users } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  Modal,
  Skeleton,
  useToast,
} from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import type { DateOnly, PrepSession } from '@/lib/data/types';
import {
  formatDate,
  formatDateShort,
  isDateOnly,
  isSunday,
  weekdayName,
} from '@/lib/domain/calendar';
import { TODAY } from '@/lib/domain/clock';
import { useChurchNow } from '@/lib/hooks/useChurchNow';
import { loadFailureMessage, saveFailureMessage } from '@/lib/utils/errorMessage';

/** How many upcoming classes show before "Show all". Enough for the next month and a half. */
const SHOWN = 6;

/** When the prep-links cron sends the day's join link, in Lagos (`vercel.json`, 15:00 UTC). */
const LINK_EMAIL_AT = '16:00';

const EMAIL_GONE_NOTE =
  "Today's 4pm link email has already gone out, so let the workforce know yourself. They can also join from Prep class in the app.";

type Pending =
  | { action: 'online'; session: PrepSession }
  | { action: 'in_person'; session: PrepSession }
  | { action: 'remove'; session: PrepSession };

export interface PrepScheduleCardProps {
  schoolYearId: string;
  /** Called after any change, so the request queue below can reload for the class it now faces. */
  onChanged: () => void;
}

/**
 * The year's upcoming prep classes, for a Super Admin to make online for everyone, add, or remove.
 *
 * "Online for everyone" is the `combined` mode: every worker may join the prep room, the 4pm email
 * sends the link to the whole workforce, and nobody spends a free Thursday. A class added here is
 * created that way, on any day but a Sunday — for a week the Thursday cannot be held in person, or
 * an extra class. Moving a Thursday is adding the new day and removing the Thursday.
 */
export function PrepScheduleCard({ schoolYearId, onChanged }: PrepScheduleCardProps) {
  const repository = useMemo(() => getRepository(), []);
  const { notify } = useToast();

  const [sessions, setSessions] = useState<PrepSession[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [isAdding, setAdding] = useState(false);
  const [newDate, setNewDate] = useState<DateOnly>('');
  const [isSaving, setSaving] = useState(false);

  /*
   * The link email goes out once, at 4pm on the class day. A class made online, or added, for today
   * after that has missed it, and the Super Admin should know to tell the workforce themselves.
   */
  const now = useChurchNow();
  const linkEmailGone = (on: DateOnly) => on === now.date && now.time >= LINK_EMAIL_AT;

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const all = await repository.listPrepSessions(schoolYearId);
      setSessions(all.filter((session) => session.sessionDate >= TODAY));
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'the prep classes'));
    }
  }, [repository, schoolYearId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(work: () => Promise<unknown>, done: string, failed: string): Promise<void> {
    setSaving(true);
    try {
      await work();
      notify('success', done);
      setPending(null);
      setAdding(false);
      await load();
      onChanged();
    } catch (error) {
      notify('error', saveFailureMessage(error, failed));
    } finally {
      setSaving(false);
    }
  }

  function confirm(): void {
    if (pending === null) return;
    const { session } = pending;
    const date = formatDate(session.sessionDate);

    if (pending.action === 'online') {
      void run(
        () => repository.setPrepSessionMode(session.id, 'combined'),
        `${date} is now online for everyone`,
        'make that class online',
      );
    } else if (pending.action === 'in_person') {
      void run(
        () => repository.setPrepSessionMode(session.id, 'physical'),
        `${date} is back in person`,
        'put that class back in person',
      );
    } else {
      void run(
        () => repository.removePrepSession(session.id),
        `The class on ${date} was removed`,
        'remove that class',
      );
    }
  }

  // Checked here so the button says what is wrong before anything is sent; the repository checks
  // the same rules again, along with the school year's dates.
  const dateProblem =
    newDate === ''
      ? null
      : !isDateOnly(newDate)
        ? 'Enter the date as YYYY-MM-DD.'
        : newDate < TODAY
          ? 'That day has passed.'
          : isSunday(newDate)
            ? 'Sunday is teaching day. Choose another day.'
            : (sessions ?? []).some((session) => session.sessionDate === newDate)
              ? 'There is already a class that day. Make it online for everyone from the list instead.'
              : null;

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<CalendarPlus className="h-5 w-5" />}
          title="Could not load the prep classes"
          description={loadError}
          action={<Button onClick={() => void load()}>Try again</Button>}
        />
      </Card>
    );
  }

  if (sessions === null) return <Skeleton className="h-48 w-full" />;

  const shown = showAll ? sessions : sessions.slice(0, SHOWN);

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Prep classes"
        subtitle="Make a class online for everyone, or add one on another day. Nobody uses a free Thursday on either."
        action={
          <Button
            size="sm"
            onClick={() => {
              setNewDate('');
              setAdding(true);
            }}
          >
            <CalendarPlus aria-hidden className="h-3.5 w-3.5" />
            Add online class
          </Button>
        }
      />

      {sessions.length === 0 ? (
        <EmptyState
          icon={<CalendarPlus className="h-5 w-5" />}
          title="No prep classes ahead"
          description="Add an online class to put one on the calendar."
        />
      ) : (
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {shown.map((session) => {
            const isOnline = session.mode === 'combined';
            const isExtra = weekdayName(session.sessionDate) !== 'Thursday';
            const hasStarted = session.startedAt !== null;

            return (
              <li key={session.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      {formatDateShort(session.sessionDate)}
                      {session.sessionDate === TODAY ? (
                        <span className="font-normal text-slate-500"> · today</span>
                      ) : null}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {isOnline ? (
                        <Badge tone="primary">
                          <Globe aria-hidden className="mr-1 h-3 w-3" />
                          Online for everyone
                        </Badge>
                      ) : (
                        <Badge tone="neutral">
                          <Users aria-hidden className="mr-1 h-3 w-3" />
                          In person
                        </Badge>
                      )}
                      {isExtra ? (
                        <Badge tone="warning">{weekdayName(session.sessionDate)}</Badge>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2">
                    {isOnline ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setPending({ action: 'in_person', session })}
                      >
                        Back to in person
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setPending({ action: 'online', session })}
                      >
                        <Globe aria-hidden className="h-3.5 w-3.5" />
                        Make online
                      </Button>
                    )}
                    {/* A class under way has a record of who is there, so it stays. */}
                    {hasStarted ? null : (
                      <Button
                        size="sm"
                        variant="danger"
                        aria-label={`Remove the class on ${formatDate(session.sessionDate)}`}
                        onClick={() => setPending({ action: 'remove', session })}
                      >
                        <Trash2 aria-hidden className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {sessions.length > SHOWN ? (
        <div className="border-t border-slate-100 px-4 py-2.5">
          <Button size="sm" variant="ghost" onClick={() => setShowAll((value) => !value)}>
            {showAll ? 'Show fewer' : `Show all ${sessions.length}`}
          </Button>
        </div>
      ) : null}

      <Modal
        isOpen={pending !== null}
        onClose={() => setPending(null)}
        title={
          pending === null
            ? ''
            : pending.action === 'online'
              ? `Make ${formatDate(pending.session.sessionDate)} online for everyone?`
              : pending.action === 'in_person'
                ? `Put ${formatDate(pending.session.sessionDate)} back in person?`
                : `Remove the class on ${formatDate(pending.session.sessionDate)}?`
        }
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setPending(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant={pending?.action === 'remove' ? 'dangerSolid' : 'primary'}
              isLoading={isSaving}
              onClick={confirm}
            >
              {pending?.action === 'online'
                ? 'Make online'
                : pending?.action === 'in_person'
                  ? 'Back to in person'
                  : 'Remove class'}
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-sm text-slate-600">
          {pending?.action === 'online' ? (
            <>
              <p>
                Everyone joins from the prep room, and nobody uses a free Thursday. Anyone who
                already used one on this class gets it back.
              </p>
              <p>
                Requests still waiting to attend online are cleared, since nobody needs to ask. The
                join link goes to the whole workforce at 4pm on the day.
              </p>
              {linkEmailGone(pending.session.sessionDate) ? (
                <p className="rounded-xl bg-warning-subtle px-3 py-2 text-xs text-amber-800">
                  {EMAIL_GONE_NOTE}
                </p>
              ) : null}
            </>
          ) : pending?.action === 'in_person' ? (
            <p>
              Workers are expected in the room again. Always-remote workers, and anyone approved to
              attend online before it was made online, can still join from the prep room — and an
              approval that used a free Thursday counts again.
            </p>
          ) : (
            <p>
              It comes off everyone&apos;s calendar. Any request to attend it online goes with it,
              and a free Thursday spent on it is given back. Use this when a Thursday&apos;s class
              has moved to another day, after adding the new day.
            </p>
          )}
        </div>
      </Modal>

      <Modal
        isOpen={isAdding}
        onClose={() => setAdding(false)}
        title="Add an online prep class"
        description="For the whole workforce, on any day but Sunday."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              isLoading={isSaving}
              disabled={newDate === '' || dateProblem !== null}
              onClick={() =>
                void run(
                  () => repository.addPrepSession(schoolYearId, newDate),
                  `Online class added for ${formatDate(newDate)}`,
                  'add that class',
                )
              }
            >
              Add class
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field
            label="Date"
            hint={
              newDate === '' || dateProblem !== null
                ? 'A Thursday, Friday, Saturday — any day but Sunday.'
                : `${weekdayName(newDate)} ${formatDate(newDate)}`
            }
            error={dateProblem ?? undefined}
          >
            <Input
              type="date"
              min={TODAY}
              value={newDate}
              onChange={(event) => setNewDate(event.target.value)}
            />
          </Field>
          <p className="rounded-xl bg-primary-subtle px-3 py-2 text-xs text-primary">
            Everyone attends online and nobody uses a free Thursday. The join link goes to the whole
            workforce at 4pm on the day, and you start the class from the prep room as usual. It
            counts like any prep class: missing it is an absence.
          </p>
          {dateProblem === null && linkEmailGone(newDate) ? (
            <p className="rounded-xl bg-warning-subtle px-3 py-2 text-xs text-amber-800">
              {EMAIL_GONE_NOTE}
            </p>
          ) : null}
        </div>
      </Modal>
    </Card>
  );
}
