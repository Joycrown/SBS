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
  SearchInput,
  Skeleton,
  useToast,
} from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import type { WorkforceRow } from '@/lib/data/repository';
import type { AttendanceStatus, Uuid } from '@/lib/data/types';
import { formatDate } from '@/lib/domain/calendar';
import { TODAY } from '@/lib/domain/clock';
import { MARKABLE_LABEL, nextMarkableDay } from '@/lib/domain/attendanceWindow';
import { ATTENDANCE_LABEL } from '@/lib/domain/labels';
import { loadFailureMessage, saveFailureMessage } from '@/lib/utils/errorMessage';
import { cn } from '@/lib/utils/cn';
import { useSession } from '@/components/layout/SessionProvider';
import { useAttendanceDay } from '../workforce/useAttendanceDay';

/**
 * Marking workforce attendance, for someone whose whole job is that.
 *
 * A separate screen rather than the Super Admin's Workforce roster with pieces removed. That roster
 * carries pass allowances, online Thursday counts and management actions — all of which an admin
 * cannot use, and all of which would exist here only to be hidden. This shows one thing: who is
 * expected today, and whether they came.
 */
export function AttendanceAdminScreen() {
  const repository = useMemo(() => getRepository(), []);
  const { notify } = useToast();
  const { session } = useSession();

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

  /*
   * The year comes from the shell rather than being fetched and then held in state.
   *
   * Holding it in state made this screen three round trips deep: the year had to arrive before
   * `schoolYearId` was set, and only then could `useAttendanceDay` start its own reads. Taking it
   * from the session means the roster and the day's attendance are both requested on first render,
   * in parallel.
   */
  const schoolYearId = session?.schoolYearId ?? '';

  const attendance = useAttendanceDay(schoolYearId);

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
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  const day = attendance.day;

  if (day === null) {
    const next = nextMarkableDay(TODAY);
    return (
      <Card className="p-6 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
          <CalendarCheck aria-hidden className="h-5 w-5" />
        </span>
        <p className="mt-3 text-sm font-semibold text-slate-900">Nothing to mark today</p>
        <p className="mt-1 text-sm text-slate-500">
          {MARKABLE_LABEL[next.kind]} opens on {formatDate(next.on)}.
        </p>
      </Card>
    );
  }

  const term = search.trim().toLowerCase();

  // Everyone, with whether they can be marked by hand attached. An excluded person still appears —
  // an admin looking for a name needs to find it and read why it cannot be marked.
  const people = rows
    .map((row) => ({
      row,
      markable: attendance.markable(row.profile.id, row.profile.isAlwaysRemote),
      status: day.status.get(row.profile.id) ?? null,
    }))
    .filter(({ row }) => term === '' || row.profile.fullName.toLowerCase().includes(term));

  const markable = people.filter((entry) => entry.markable.canMark);
  const unmarked = markable.filter((entry) => entry.status === null);
  const marked = markable.length - unmarked.length;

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
      {/* The pass queue lives on its own screen now, where the sidebar badge points. Deciding the
          same request in two places invites acting on it twice. */}
      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="label-micro">{MARKABLE_LABEL[day.kind]}</p>
            <p className="text-lg font-bold text-slate-900">{formatDate(day.on)}</p>
          </div>
          <Badge tone={unmarked.length === 0 ? 'success' : 'primary'}>
            {marked} of {markable.length} marked
          </Badge>
        </div>

        {unmarked.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            Everyone who can be marked by hand has been.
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

        {day.kind === 'prep' && day.onlineIds.size > 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            {day.onlineIds.size} attending online. The prep room records those, so they are not
            marked here.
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
                    <Badge tone="neutral">Recorded by the prep room</Badge>
                  )}
                </div>

                {/* The reason, on the row it applies to. An unexplained missing control reads as a
                    fault rather than a rule. */}
                {canMark.canMark || canMark.reason === null ? null : (
                  <p className={cn('mt-1.5 text-xs text-slate-500', 'sm:pl-11')}>
                    {canMark.reason}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
