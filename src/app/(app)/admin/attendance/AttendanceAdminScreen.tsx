'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarCheck, CheckCheck, Users } from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  SearchInput,
  Select,
  Skeleton,
  useToast,
} from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import type { WorkforceRow } from '@/lib/data/repository';
import type { AttendanceStatus, DateOnly, Uuid } from '@/lib/data/types';
import { formatDate } from '@/lib/domain/calendar';
import { TODAY } from '@/lib/domain/clock';
import { MARKABLE_LABEL, markableToday, type MarkableKind } from '@/lib/domain/attendanceWindow';
import { ATTENDANCE_LABEL } from '@/lib/domain/labels';
import { sundaysToDate } from '@/lib/domain/sundayActivity';
import { loadFailureMessage, saveFailureMessage } from '@/lib/utils/errorMessage';
import { useSession } from '@/components/layout/SessionProvider';
import { roomRecordLabel, useAttendanceDay } from '../workforce/useAttendanceDay';

interface DayOption {
  on: DateOnly;
  kind: MarkableKind;
}

/**
 * Marking workforce attendance, for someone whose whole job is that.
 *
 * A separate screen rather than the Super Admin's Workforce roster with pieces removed. That roster
 * carries pass allowances, online Thursday counts and management actions — all of which an admin
 * cannot use, and all of which would exist here only to be hidden. This shows one thing: who is
 * expected on the day, and whether they came.
 *
 * An admin marks today. A Super Admin can also choose an earlier Thursday or Sunday, to mark one
 * that was missed or correct one found wrong.
 */
export function AttendanceAdminScreen() {
  const repository = useMemo(() => getRepository(), []);
  const { notify } = useToast();
  const { session } = useSession();
  const isSuperAdmin = session?.roles.includes('super_admin') ?? false;

  const [rows, setRows] = useState<WorkforceRow[] | null>(null);
  const [search, setSearch] = useState('');
  /*
   * The mark being saved: whose, and which one. Holding only the worker made Present and Absent both
   * spin when one was pressed, which reads as both being saved. The one pressed spins; its partner is
   * only disabled, so a second mark cannot race the first.
   */
  const [saving, setSaving] = useState<{ profileId: Uuid; status: AttendanceStatus } | null>(null);
  const [isBulkSaving, setBulkSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** Earlier days a Super Admin can choose, most recent first. Empty for anyone else. */
  const [earlierDays, setEarlierDays] = useState<DayOption[]>([]);
  /** The day chosen, or undefined for today. */
  const [chosenOn, setChosenOn] = useState<DateOnly | undefined>(undefined);
  /**
   * What today holds, for the picker's label. Corrected once the calendar loads: a prep class can be
   * added on another day or a Thursday taken off, which the day of the week alone cannot tell.
   */
  const [todayKind, setTodayKind] = useState<MarkableKind | null>(() => markableToday(TODAY).kind);

  /*
   * The year comes from the shell rather than being fetched and then held in state.
   *
   * Holding it in state made this screen three round trips deep: the year had to arrive before
   * `schoolYearId` was set, and only then could `useAttendanceDay` start its own reads. Taking it
   * from the session means the roster and the day's attendance are both requested on first render,
   * in parallel.
   */
  const schoolYearId = session?.schoolYearId ?? '';

  const attendance = useAttendanceDay(schoolYearId, chosenOn);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      if (schoolYearId === '') throw new Error('No active school year');

      setRows(await repository.listWorkforceRows(schoolYearId));
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'the workforce'));
    }
  }, [repository, schoolYearId]);

  useEffect(() => {
    void load();
  }, [load]);

  /*
   * The year's prep classes and Sundays so far, for a Super Admin to choose from. Read beside the
   * roster rather than before it, and only for them: an admin marks today and has no use for the list.
   * A failure leaves the list empty, which hides the choice but leaves today's marking working.
   */
  useEffect(() => {
    if (!isSuperAdmin || schoolYearId === '') return;
    let cancelled = false;

    void Promise.all([repository.listPrepSessions(schoolYearId), repository.listQuarters(schoolYearId)])
      .then(([sessions, quarters]) => {
        if (cancelled) return;
        setTodayKind(
          sessions.some((prep) => prep.sessionDate === TODAY)
            ? 'prep'
            : markableToday(TODAY).kind === 'sunday'
              ? 'sunday'
              : null,
        );
        const days: DayOption[] = [
          ...sessions
            .filter((prep) => prep.sessionDate < TODAY)
            .map((prep) => ({ on: prep.sessionDate, kind: 'prep' as const })),
          ...sundaysToDate(quarters, TODAY)
            .filter((sunday) => sunday.date < TODAY)
            .map((sunday) => ({ on: sunday.date, kind: 'sunday' as const })),
        ];
        setEarlierDays(days.sort((a, b) => b.on.localeCompare(a.on)));
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [isSuperAdmin, repository, schoolYearId]);

  const mark = useCallback(
    async (profileId: Uuid, status: AttendanceStatus) => {
      setSaving({ profileId, status });
      try {
        await attendance.mark(profileId, status);
        await attendance.reload();
      } catch (error) {
        notify('error', saveFailureMessage(error, 'save that mark'));
      } finally {
        setSaving(null);
      }
    },
    [attendance, notify],
  );

  // Shown above every state below, so changing the day never takes the choice off the screen.
  const picker =
    earlierDays.length === 0 ? null : (
      <Card className="p-4">
        <Field
          label="Day"
          hint="As a Super Admin you can also mark or correct an earlier prep class or Sunday."
        >
          <Select
            value={chosenOn ?? ''}
            onChange={(event) =>
              setChosenOn(event.target.value === '' ? undefined : event.target.value)
            }
          >
            <option value="">
              Today{todayKind === null ? ' — nothing to mark' : ` · ${MARKABLE_LABEL[todayKind]}`}
            </option>
            {earlierDays.map((option) => (
              <option key={option.on} value={option.on}>
                {formatDate(option.on)} · {MARKABLE_LABEL[option.kind]}
              </option>
            ))}
          </Select>
        </Field>
      </Card>
    );

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="Could not load the workforce"
          description={loadError}
          action={<Button onClick={() => void load()}>Try again</Button>}
        />
      </Card>
    );
  }

  if (rows === null || !attendance.isReady) {
    return (
      <div className="space-y-3">
        {picker}
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  const day = attendance.day;

  if (day === null) {
    const next = attendance.nextDay;
    return (
      <div className="space-y-3">
        {picker}
        <Card className="p-6 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
            <CalendarCheck aria-hidden className="h-5 w-5" />
          </span>
          <p className="mt-3 text-sm font-semibold text-slate-900">Nothing to mark today</p>
          <p className="mt-1 text-sm text-slate-500">
            {MARKABLE_LABEL[next.kind]} opens on {formatDate(next.on)}.
          </p>
        </Card>
      </div>
    );
  }

  const term = search.trim().toLowerCase();

  // Everyone, with whether they can be marked by hand attached. Nobody is left off — an admin
  // looking for a name needs to find it, and read what the room recorded for them.
  const people = rows
    .map((row) => ({
      row,
      markable: attendance.markable(row.profile.id, row.profile.isAlwaysRemote),
      status: day.status.get(row.profile.id) ?? null,
    }))
    .filter(({ row }) => term === '' || row.profile.fullName.toLowerCase().includes(term));

  // Marking everyone at once covers those on site. Anyone online is the room's to record, and is
  // marked by hand one at a time only when it missed them.
  const markable = people.filter((entry) => entry.markable.canMark && !entry.markable.isOnline);
  const unmarked = markable.filter((entry) => entry.status === null);
  const marked = markable.length - unmarked.length;
  const onlineCount = people.filter((entry) => entry.markable.isOnline).length;

  async function markAllRemaining(): Promise<void> {
    setBulkSaving(true);
    try {
      // Sequential: these upsert on a unique key, and concurrent writes to the same index race.
      for (const entry of unmarked) {
        await attendance.mark(entry.row.profile.id, 'present');
      }
      notify('success', `${unmarked.length} marked present`);
      await attendance.reload();
    } catch (error) {
      notify('error', saveFailureMessage(error, 'mark the remaining workers'));
    } finally {
      setBulkSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      {picker}

      {/* The pass queue lives on its own screen now, where the sidebar badge points. Deciding the
          same request in two places invites acting on it twice. */}
      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="label-micro">
              {MARKABLE_LABEL[day.kind]}
              {day.on === TODAY ? '' : ' · earlier day'}
            </p>
            <p className="text-lg font-bold text-slate-900">{formatDate(day.on)}</p>
          </div>
          <Badge tone={unmarked.length === 0 ? 'success' : 'primary'}>
            {marked} of {markable.length} marked
          </Badge>
        </div>

        {attendance.closedMessage !== null ? (
          // Said once here, rather than under every name in the list.
          <p className="mt-3 text-sm text-slate-600">{attendance.closedMessage}</p>
        ) : unmarked.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            Everyone on site has been marked.
          </p>
        ) : (
          <Button
            className="mt-3"
            isLoading={isBulkSaving}
            onClick={() => void markAllRemaining()}
          >
            <CheckCheck aria-hidden className="h-4 w-4" />
            Mark the remaining {unmarked.length} present
          </Button>
        )}

        {onlineCount > 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            {onlineCount} attending online. The prep room records them, so they are left out of
            marking everyone at once. If it missed someone, mark them by hand below.
          </p>
        ) : null}
      </Card>

      <Card className="p-4">
        <SearchInput value={search} onChange={setSearch} placeholder="Search workforce by name" />
      </Card>

      <Card className="overflow-hidden">
        <CardHeader
          title="Workforce"
          subtitle={
            term === ''
              ? `${rows.length} ${rows.length === 1 ? 'person' : 'people'}`
              : `${people.length} of ${rows.length} match`
          }
        />

        {people.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="No workforce match"
            description="Try a different name."
          />
        ) : (
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {people.map(({ row, markable: canMark, status }) => (
              <li key={row.profile.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar fullName={row.profile.fullName} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {row.profile.fullName}
                      </p>
                      <p className="truncate text-xs text-slate-400">
                        {row.className ?? 'No class this year'}
                        {canMark.isOnline ? ' · Online' : ''}
                      </p>
                    </div>
                  </div>

                  {canMark.canMark ? (
                    <div className="flex shrink-0 gap-2">
                      {(['present', 'absent'] as const).map((value) => (
                        <Button
                          key={value}
                          size="sm"
                          variant={status === value ? 'primary' : 'outline'}
                          isLoading={
                            saving?.profileId === row.profile.id && saving.status === value
                          }
                          disabled={saving?.profileId === row.profile.id}
                          onClick={() => void mark(row.profile.id, value)}
                        >
                          {ATTENDANCE_LABEL[value]}
                        </Button>
                      ))}
                    </div>
                  ) : (
                    <Badge tone="neutral">
                      {status === null ? 'Closed' : `${ATTENDANCE_LABEL[status]} · closed`}
                    </Badge>
                  )}
                </div>

                {/* What the room did for this person, on their row. A hand mark replaces it, so it
                    is made knowing what is being replaced. */}
                {canMark.roomRecord !== null ? (
                  <p className="mt-1.5 text-xs text-slate-500 sm:pl-11">
                    {roomRecordLabel(canMark.roomRecord)}
                    {canMark.canMark ? ' A mark here replaces it.' : ''}
                  </p>
                ) : canMark.isOnline && canMark.canMark ? (
                  <p className="mt-1.5 text-xs text-slate-500 sm:pl-11">
                    No record from the prep room yet. Mark them by hand only if it missed them.
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
