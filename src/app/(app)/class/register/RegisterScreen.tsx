'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarX, CheckCheck, ClipboardList, Lock, UserPlus } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  MarkStudentModal,
  Modal,
  Skeleton,
  useToast,
  type MarkTarget,
} from '@/components/ui';
import { useSession } from '@/components/layout/SessionProvider';
import { getRepository } from '@/lib/data/provider';
import { notifyClassWelcome } from '@/lib/email/client';
import { loadFailureMessage, saveFailureMessage } from '@/lib/utils/errorMessage';
import { churchNow } from '@/lib/domain/clock';
import { useChurchNow } from '@/lib/hooks/useChurchNow';
import type { ClassSession, Quarter, Student, Uuid } from '@/lib/data/types';
import type { RosterRow, VisitorRosterRow } from '@/lib/data/repository';
import {
  formatNaira,
  markAllPresent,
  totals,
  visitorsPresent,
  type RegisterRowState,
} from '@/lib/domain/register';
import { MAX_SESSION_SCORE } from '@/lib/domain/scoring';
import { quarterOn } from '@/lib/domain/schoolYear';
import {
  ACCESS_MESSAGE,
  formatMinutes,
  OPEN_MARKING,
  OPEN_MARKING_MESSAGE,
  minutesRemaining,
  REGISTER_CLOSES_LABEL,
  sessionAccess,
} from '@/lib/domain/sessionAccess';
import { cn } from '@/lib/utils/cn';
import { OfferingCard } from './OfferingCard';
import { VisitorModal } from './VisitorModal';
import { RegisterListRow } from './RegisterListRow';
import { WeekSelector } from './WeekSelector';

const AUTOSAVE_DELAY_MS = 700;

interface LoadedState {
  quarter: Quarter;
  sessions: ClassSession[];
  session: ClassSession;
  students: Student[];
  rows: RegisterRowState[];
  visitors: VisitorRosterRow[];
  visitorRows: RegisterRowState[];
}

function toRowState(roster: readonly RosterRow[]): RegisterRowState[] {
  return roster.map(({ student, entry }) => ({
    studentId: student.id,
    attendance: entry?.attendance ?? null,
    participation: entry?.participationScore ?? null,
    classwork: entry?.classworkScore ?? null,
    save: 'clean',
  }));
}

export function RegisterScreen({ classId }: { classId: Uuid }) {
  const repository = useMemo(() => getRepository(), []);
  const { session: appSession } = useSession();
  const schoolYearId = appSession?.schoolYearId ?? null;
  const { notify } = useToast();
  // Kept current so the register locks itself at 10:15 if it is open on someone's phone.
  const now = useChurchNow();

  const [state, setState] = useState<LoadedState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(true);
  const [isVisitorModalOpen, setVisitorModalOpen] = useState(false);
  const [target, setTarget] = useState<MarkTarget | null>(null);
  const [blocked, setBlocked] = useState<ClassSession | null>(null);

  const pending = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  /**
   * Names by id, for messages about a save that failed after the fact.
   *
   * Read through a ref rather than from `state` so the autosave callback below does not depend on
   * it — depending on state would rebuild the callback on every keystroke and restart the debounce.
   */
  const nameById = useRef(new Map<string, string>());
  const nameOf = useCallback((id: string): string | null => nameById.current.get(id) ?? null, []);

  const loadSession = useCallback(
    async (sessionId?: Uuid) => {
      setBusy(true);
      setLoadError(null);

      try {
        // The year comes from the shell, which has already loaded it. Fetching it here first made
        // the register four serial round trips deep before a single name could be drawn — on the
        // one screen that is opened by every class, on a phone, every Sunday morning.
        if (schoolYearId === null) throw new Error('No active school year');

        // Read here rather than from `now`, which would rebuild this callback — and reload the
        // whole register — every time the minute changed.
        const moment = churchNow();

        // The quarter today falls in. This was the year's first quarter whatever the date, which
        // left every class from the second quarter on with no Sunday to mark.
        const quarters = await repository.listQuarters(schoolYearId);
        const quarter = quarterOn(quarters, moment.date);
        if (quarter === null) throw new Error('No quarters defined');

        const sessions = await repository.listQuarterSessions(classId, quarter.id);
        // The most recent Sunday that has arrived: today's when it is Sunday, which is also the only
        // one open under the 10:15 rule. Not "the first editable one" — with open marking every
        // Sunday is editable, and that would open week 1.
        const session =
          sessions.find((candidate) => candidate.id === sessionId) ??
          [...sessions].reverse().find((candidate) => candidate.sessionDate <= moment.date) ??
          sessions[0];
        if (session === undefined) throw new Error('No sessions for this quarter');

        // Handed the session already in hand, so neither has to fetch it again to learn its class
        // and date: one round trip for both, where it was three.
        const [roster, visitors] = await Promise.all([
          repository.getRoster(session.id, session.classId),
          repository.listSessionVisitors(session.id, session),
        ]);

        nameById.current = new Map([
          ...roster.map((entry): [string, string] => [entry.student.id, entry.student.fullName]),
          ...visitors.map((row): [string, string] => [row.visitor.id, row.visitor.fullName]),
        ]);

        setState({
          quarter,
          sessions,
          session,
          students: roster.map((entry) => entry.student),
          rows: toRowState(roster),
          visitors,
          visitorRows: visitors.map((row) => ({
            studentId: row.visitor.id,
            attendance: row.attendance?.attendance ?? null,
            participation: row.attendance?.participationScore ?? null,
            classwork: row.attendance?.classworkScore ?? null,
            save: 'clean',
          })),
        });
      } catch (error) {
        setLoadError(loadFailureMessage(error, 'the register'));
      } finally {
        setBusy(false);
      }
    },
    [classId, repository, schoolYearId],
  );

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  useEffect(() => {
    const timers = pending.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const persist = useCallback(
    (sessionId: Uuid, row: RegisterRowState) => {
      const attendance = row.attendance;
      if (attendance === null) return;

      const existing = pending.current.get(row.studentId);
      if (existing !== undefined) clearTimeout(existing);

      const timer = setTimeout(() => {
        pending.current.delete(row.studentId);
        setState((current) =>
          current === null
            ? current
            : {
                ...current,
                rows: current.rows.map((candidate) =>
                  candidate.studentId === row.studentId
                    ? { ...candidate, save: 'saving' }
                    : candidate,
                ),
              },
        );

        void repository
          .saveRegisterEntry({
            classSessionId: sessionId,
            studentId: row.studentId,
            attendance,
            participationScore: row.participation ?? 0,
            classworkScore: row.classwork ?? 0,
          })
          .then(() => {
            setState((current) =>
              current === null
                ? current
                : {
                    ...current,
                    rows: current.rows.map((candidate) =>
                      candidate.studentId === row.studentId
                        ? { ...candidate, save: 'saved' }
                        : candidate,
                    ),
                  },
            );
          })
          .catch((error: unknown) => {
            setState((current) =>
              current === null
                ? current
                : {
                    ...current,
                    rows: current.rows.map((candidate) =>
                      candidate.studentId === row.studentId
                        ? { ...candidate, save: 'failed' }
                        : candidate,
                    ),
                  },
            );

            // Named so the workforce knows whose mark to check, rather than finding out next
            // Sunday. The row badge marks which one; the toast says why it failed.
            const name = nameOf(row.studentId);
            notify('error', saveFailureMessage(error, name === null ? 'that entry' : `save ${name}`));
          });
      }, AUTOSAVE_DELAY_MS);

      pending.current.set(row.studentId, timer);
    },
    [repository, nameOf, notify],
  );

  const updateRow = useCallback(
    (studentId: string, transform: (row: RegisterRowState) => RegisterRowState) => {
      setState((current) => {
        if (current === null) return current;

        let updated: RegisterRowState | null = null;
        const rows = current.rows.map((row) => {
          if (row.studentId !== studentId) return row;
          updated = transform(row);
          return updated;
        });

        if (updated !== null) persist(current.session.id, updated);
        return { ...current, rows };
      });
    },
    [persist],
  );

  const updateVisitorRow = useCallback(
    (visitorId: string, transform: (row: RegisterRowState) => RegisterRowState) => {
      setState((current) => {
        if (current === null) return current;

        let updated: RegisterRowState | null = null;
        const visitorRows = current.visitorRows.map((row) => {
          if (row.studentId !== visitorId) return row;
          updated = transform(row);
          return updated;
        });

        const target = updated as RegisterRowState | null;
        if (target !== null && target.attendance !== null) {
          void repository.saveVisitorAttendance({
            visitorId,
            classSessionId: current.session.id,
            attendance: target.attendance,
            participationScore: target.participation ?? 0,
            classworkScore: target.classwork ?? 0,
          });
        }

        return { ...current, visitorRows };
      });
    },
    [repository],
  );

  // Visitor marks are kept out of the class summary: they are not enrolled, so they must not
  // move class averages or prize rankings.
  const summary = useMemo(() => (state === null ? null : totals(state.rows)), [state]);
  const visitorCount = useMemo(
    () => (state === null ? 0 : visitorsPresent(state.visitorRows)),
    [state],
  );
  const access = state === null ? 'editable' : sessionAccess(state.session.sessionDate, now);
  const isLocked = state?.session.lockedAt !== null && state?.session.lockedAt !== undefined;
  // Workforce lose write access at 10:15 on the Sunday; Super Admin edits from the student profile
  // instead.
  const isReadOnly = isLocked || access !== 'editable';
  const minutesLeft = state === null ? 0 : minutesRemaining(state.session.sessionDate, now);

  if (isBusy && state === null) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-20 w-full" />
        {[0, 1, 2, 3].map((n) => (
          <Skeleton key={n} className="h-28 w-full" />
        ))}
      </div>
    );
  }

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<ClipboardList className="h-5 w-5" />}
          title="Could not load the register"
          description={loadError}
          action={<Button onClick={() => void loadSession()}>Try again</Button>}
        />
      </Card>
    );
  }

  if (state === null || summary === null) return null;

  return (
    <div className="space-y-3">
      <WeekSelector
        sessions={state.sessions}
        quarter={state.quarter}
        activeId={state.session.id}
        now={now}
        canOpenAnySession={false}
        onSelect={(id) => void loadSession(id)}
        onBlocked={setBlocked}
      />

      <Modal
        isOpen={blocked !== null}
        onClose={() => setBlocked(null)}
        title="This Sunday has not happened yet"
        footer={
          <Button size="sm" onClick={() => setBlocked(null)}>
            Got it
          </Button>
        }
      >
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-warning-subtle text-amber-600">
            <CalendarX aria-hidden className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm text-slate-700">{ACCESS_MESSAGE.future}</p>
            {blocked === null ? null : (
              <p className="mt-2 text-xs text-slate-500">
                You tried to open {blocked.sessionDate}, week {blocked.weekOrdinal}.
              </p>
            )}
          </div>
        </div>
      </Modal>

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="success">{summary.present} present</Badge>
            <Badge tone="warning">{summary.late} late</Badge>
            <Badge tone="danger">{summary.absent} absent</Badge>
            {/* Visitors sit apart from present/late/absent: those describe the enrolled roster, and
                a visitor is not on it. Shown only when some attended, so a normal Sunday is not
                cluttered by a zero. */}
            {visitorCount > 0 ? (
              <Badge tone="primary">
                {visitorCount} {visitorCount === 1 ? 'visitor' : 'visitors'}
              </Badge>
            ) : null}
            {summary.unrecorded > 0 ? <Badge>{summary.unrecorded} unrecorded</Badge> : null}
          </div>

          <div className="text-right">
            <p className="label-micro">Class average</p>
            <p className="text-lg font-bold text-primary">
              {summary.averageScore.toFixed(1)}
              <span className="text-xs font-medium text-slate-400">/{MAX_SESSION_SCORE}</span>
            </p>
          </div>
        </div>

        {isReadOnly ? (
          <p className="mt-3 flex items-start gap-1.5 text-xs text-slate-500">
            <Lock aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {access === 'future' ? ACCESS_MESSAGE.future : ACCESS_MESSAGE.closed}
          </p>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            className="mt-3"
            disabled={summary.unrecorded === 0}
            onClick={() => {
              setState((current) => {
                if (current === null) return current;

                const rows = markAllPresent(current.rows);
                for (const row of rows) {
                  const before = current.rows.find((c) => c.studentId === row.studentId);
                  if (before?.attendance === null) persist(current.session.id, row);
                }
                return { ...current, rows };
              });
              notify('info', 'Unmarked students set to present');
            }}
          >
            <CheckCheck aria-hidden className="h-4 w-4" />
            Mark remaining present
          </Button>
        )}

        {isReadOnly ? null : (
          <p
            className={cn(
              'mt-2.5 text-xs',
              // The last quarter of an hour is when a class still marking needs to hurry.
              !OPEN_MARKING && minutesLeft <= 15 ? 'font-semibold text-amber-700' : 'text-slate-400',
            )}
          >
            {OPEN_MARKING
              ? OPEN_MARKING_MESSAGE
              : `Marking closes at ${REGISTER_CLOSES_LABEL} today — ${formatMinutes(minutesLeft)} left.`}
          </p>
        )}
      </Card>

      <OfferingCard
        amount={state.session.offeringAmount}
        isReadOnly={isReadOnly}
        onSave={async (amount) => {
          const saved = await repository.saveSessionOffering(state.session.id, amount);
          setState((current) => (current === null ? current : { ...current, session: saved }));
        }}
      />

      <VisitorModal
        isOpen={isVisitorModalOpen}
        classId={classId}
        classSessionId={state.session.id}
        onClose={() => setVisitorModalOpen(false)}
        onCheckDuplicates={(input) => repository.findContactMatches(input)}
        onSave={async (input) => {
          await repository.addVisitor(input);
          notify('success', 'Visitor recorded');
          await loadSession(state.session.id);
        }}
      />

      <Card className={cn('overflow-hidden', isBusy && 'opacity-60')}>
        {state.rows.length === 0 && state.visitors.length === 0 ? (
          <EmptyState
            icon={<ClipboardList className="h-5 w-5" />}
            title="No students enrolled"
            description="Add students to this class before recording a register."
          />
        ) : (
          <ul>
            {state.rows.map((row) => {
              const student = state.students.find((candidate) => candidate.id === row.studentId);
              if (student === undefined) return null;

              return (
                <RegisterListRow
                  key={row.studentId}
                  fullName={student.fullName}
                  subtitle={student.studentCode}
                  row={row}
                  isReadOnly={isReadOnly}
                  onOpen={() =>
                    setTarget({
                      id: row.studentId,
                      fullName: student.fullName,
                      subtitle: student.studentCode,
                      isVisitor: false,
                      isConvertible: false,
                      row,
                    })
                  }
                  onRetry={() => updateRow(row.studentId, (current) => ({ ...current }))}
                />
              );
            })}

            {state.visitors.map((entry) => {
              const row = state.visitorRows.find(
                (candidate) => candidate.studentId === entry.visitor.id,
              );
              if (row === undefined) return null;

              const subtitle = `Visitor · ${entry.attendedCount} ${
                entry.attendedCount === 1 ? 'Sunday' : 'Sundays'
              } attended`;

              return (
                <RegisterListRow
                  key={entry.visitor.id}
                  fullName={entry.visitor.fullName}
                  subtitle={subtitle}
                  row={row}
                  isVisitor
                  isConvertible={entry.isConvertible}
                  isReadOnly={isReadOnly}
                  onOpen={() =>
                    setTarget({
                      id: entry.visitor.id,
                      fullName: entry.visitor.fullName,
                      subtitle,
                      isVisitor: true,
                      isConvertible: entry.isConvertible,
                      row,
                    })
                  }
                  onRetry={() => updateVisitorRow(entry.visitor.id, (current) => ({ ...current }))}
                />
              );
            })}
          </ul>
        )}

        {isReadOnly ? null : (
          <div className="border-t border-slate-100 p-3">
            <Button variant="outline" fullWidth onClick={() => setVisitorModalOpen(true)}>
              <UserPlus aria-hidden className="h-4 w-4" />
              Add visitor
            </Button>
          </div>
        )}
      </Card>

      <MarkStudentModal
        target={target}
        onClose={() => setTarget(null)}
        onSubmit={(id, row) => {
          const isVisitor = state.visitors.some((entry) => entry.visitor.id === id);
          if (isVisitor) updateVisitorRow(id, () => row);
          else updateRow(id, () => row);
          setTarget(null);
        }}
        onConvert={async (id) => {
          const visitor = state.visitors.find((entry) => entry.visitor.id === id);
          const student = await repository.convertVisitorToStudent(id, classId);
          void notifyClassWelcome(student.id);
          notify('success', `${visitor?.visitor.fullName ?? 'Visitor'} is now enrolled`);
          setTarget(null);
          await loadSession(state.session.id);
        }}
      />

      <p className="px-1 pb-2 text-xs text-slate-400">
        Offering recorded: {formatNaira(state.session.offeringAmount)} · {summary.recordedCount} of{' '}
        {state.rows.length} students recorded
      </p>
    </div>
  );
}
