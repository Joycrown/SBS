'use client';

import { useState } from 'react';
import { CalendarCheck, CheckCheck } from 'lucide-react';
import { Badge, Button, Card, CardHeader, Skeleton, useToast } from '@/components/ui';
import type { WorkforceRow } from '@/lib/data/repository';
import type { Uuid } from '@/lib/data/types';
import { formatDate } from '@/lib/domain/calendar';
import { TODAY } from '@/lib/domain/clock';
import { MARKABLE_LABEL, nextMarkableDay } from '@/lib/domain/attendanceWindow';
import { saveFailureMessage } from '@/lib/utils/errorMessage';
import type { AttendanceDayState } from './useAttendanceDay';

export interface AttendanceMarkingProps {
  workforce: readonly WorkforceRow[];
  /** Which workers are ticked in the list below, so a bulk mark applies to exactly those. */
  selectedIds: readonly Uuid[];
  attendance: AttendanceDayState;
  onMarked: () => void | Promise<void>;
}

/**
 * Marking prep and Sunday attendance from the Workforce screen.
 *
 * Presentational: the day, its records and the write all come from `useAttendanceDay`, which the
 * screen owns. Loading them here as well meant the same Thursday was fetched by three components
 * and reloaded three times after one write.
 */
export function AttendanceMarking({
  workforce,
  selectedIds,
  attendance,
  onMarked,
}: AttendanceMarkingProps) {
  const { notify } = useToast();
  const [isBusy, setBusy] = useState(false);

  const { day, isReady, markable, mark, closedMessage } = attendance;

  if (!isReady) return <Skeleton className="h-28 w-full" />;

  if (day === null) {
    const next = nextMarkableDay(TODAY);
    return (
      <Card className="p-4">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
            <CalendarCheck aria-hidden className="h-4 w-4" />
          </span>
          <p className="label-micro">Nothing to mark today</p>
        </div>
        <p className="mt-1.5 text-sm text-slate-600">
          {MARKABLE_LABEL[next.kind]} opens on {formatDate(next.on)}.
        </p>
      </Card>
    );
  }

  // Those a person marks: everyone on site. Online workers can be marked one at a time if the room
  // missed them, but a bulk "present" must not stand in for the room's measurement.
  const eligible = workforce.filter((row) => {
    const result = markable(row.profile.id, row.profile.isAlwaysRemote);
    return result.canMark && !result.isOnline;
  });
  const marked = eligible.filter((row) => day.status.has(row.profile.id)).length;
  // A bulk mark applies to the ticked workers, narrowed to those it may touch.
  const chosen = eligible.filter((row) => selectedIds.includes(row.profile.id));

  async function markMany(rows: readonly WorkforceRow[]): Promise<void> {
    setBusy(true);
    try {
      // Sequential rather than parallel: these upsert on a unique key, and concurrent writes to the
      // same index race. A handful of rows is fast enough either way.
      for (const row of rows) {
        await mark(row.profile.id, 'present');
      }
      notify('success', `${rows.length} marked present`);
      await onMarked();
    } catch (error) {
      notify('error', saveFailureMessage(error, 'mark those workers'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title={`${MARKABLE_LABEL[day.kind]} · ${formatDate(day.on)}`}
        subtitle={
          eligible.length === 0
            ? 'Nobody to mark by hand today'
            : `${marked} of ${eligible.length} marked`
        }
        action={
          day.kind === 'prep' && day.onlineIds.size > 0 ? (
            <Badge tone="primary">{day.onlineIds.size} online</Badge>
          ) : null
        }
      />

      <div className="space-y-3 p-4">
        {/* Said once here, rather than leaving every worker's buttons gone without a reason. */}
        {closedMessage !== null ? (
          <p className="text-sm text-slate-600">{closedMessage}</p>
        ) : selectedIds.length === 0 ? (
          <p className="text-sm text-slate-500">
            Tick workers in the list below to mark several at once, or open one for their own record.
          </p>
        ) : (
          <>
            <Button
              isLoading={isBusy}
              disabled={chosen.length === 0}
              onClick={() => void markMany(chosen)}
            >
              <CheckCheck aria-hidden className="h-4 w-4" />
              Mark {chosen.length} selected present
            </Button>
            {chosen.length < selectedIds.length ? (
              <p className="text-xs text-slate-500">
                {selectedIds.length - chosen.length} of the {selectedIds.length} selected are
                attending online, so the prep room records them. Open one to mark them by hand if
                the room missed them.
              </p>
            ) : null}
          </>
        )}

        {day.kind === 'prep' && day.onlineIds.size > 0 ? (
          <p className="text-xs text-slate-400">
            Workers attending online are left out of marking several at once: the prep room records
            their minutes. If it missed someone, open them to mark them by hand.
          </p>
        ) : null}
      </div>
    </Card>
  );
}
