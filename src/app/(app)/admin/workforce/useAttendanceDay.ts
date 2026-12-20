'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSession } from '@/components/layout/SessionProvider';
import { getRepository } from '@/lib/data/provider';
import type { AttendanceStatus, DateOnly, PrepSession, Uuid } from '@/lib/data/types';
import { TODAY } from '@/lib/domain/clock';
import {
  markableToday,
  prepMarkable,
  prepMarkingOpen,
  PREP_MARK_BLOCK_MESSAGE,
  PREP_MARKING_CLOSED_MESSAGE,
  PREP_ONLINE_NOTE,
  type MarkableKind,
} from '@/lib/domain/attendanceWindow';
import { ATTENDANCE_LABEL } from '@/lib/domain/labels';
import { useChurchNow } from '@/lib/hooks/useChurchNow';

/**
 * Everything about the day being marked, loaded once for the whole Workforce screen.
 *
 * The marking panel, each worker's card and the grant action all need the same Thursday: its
 * session, who already has a record, and who is attending online. Fetching that per component meant
 * three copies of the same queries and three reloads after one write.
 */
export interface AttendanceDay {
  kind: MarkableKind;
  /** The date being marked: today, or an earlier day a Super Admin chose. */
  on: DateOnly;
  /** Null on a Sunday: only prep is tied to a session row. */
  session: PrepSession | null;
  status: Map<Uuid, AttendanceStatus>;
  /** What the prep room recorded, for those it did, so a hand mark can be made knowing it. */
  roomRecords: Map<Uuid, RoomRecord>;
  /** Attending online this Thursday, by their own claim or an administrator's grant. */
  onlineIds: Set<Uuid>;
}

export interface RoomRecord {
  status: AttendanceStatus;
  minutes: number;
}

/** Whether one worker can be marked by hand on the day, and what to say beside them. */
export interface WorkerMarkable {
  canMark: boolean;
  /** Why not, when they cannot. */
  reason: string | null;
  /**
   * The prep room normally records them. They can still be marked one at a time, in case it
   * missed them, but marking everyone at once leaves them out.
   */
  isOnline: boolean;
  /** Said beside an online worker, so a hand mark is made knowing it is the fallback. */
  onlineNote: string | null;
  /** The room's own record, when it made one. A hand mark replaces it. */
  roomRecord: RoomRecord | null;
}

export interface AttendanceDayState {
  /** Null when the day is neither a Thursday nor a Sunday. */
  day: AttendanceDay | null;
  isReady: boolean;
  reload: () => Promise<void>;
  markable: (profileId: Uuid, isAlwaysRemote: boolean) => WorkerMarkable;
  /** Set once Thursday's hand-marking has closed for the person looking, to say so once. */
  closedMessage: string | null;
  mark: (profileId: Uuid, status: AttendanceStatus) => Promise<void>;
}

/** What the room recorded, as a sentence for beside the marking buttons. */
export function roomRecordLabel(record: RoomRecord): string {
  const minutes = `${record.minutes} ${record.minutes === 1 ? 'minute' : 'minutes'}`;
  return `The prep room recorded them ${ATTENDANCE_LABEL[record.status].toLowerCase()}, online ${minutes}.`;
}

const NOT_MARKABLE: WorkerMarkable = {
  canMark: false,
  reason: null,
  isOnline: false,
  onlineNote: null,
  roomRecord: null,
};

/**
 * @param on The day to mark. Today when omitted; only a Super Admin is offered an earlier one, and
 *   the database refuses anyone else a past Thursday regardless.
 */
export function useAttendanceDay(schoolYearId: string, on?: DateOnly): AttendanceDayState {
  const repository = useMemo(() => getRepository(), []);
  const [day, setDay] = useState<AttendanceDay | null>(null);
  const [isReady, setReady] = useState(false);

  const window = useMemo(() => markableToday(on ?? TODAY), [on]);

  /*
   * Thursday's hand-marking closes at 7:30pm for an attendance admin; a Super Admin has no closing
   * time. The time is re-read every 15 seconds, so a screen open across 7:30 closes itself within a
   * quarter of a minute of the database, which enforces the same rule.
   */
  const now = useChurchNow();
  const { session: viewer } = useSession();
  const isSuperAdmin = viewer?.roles.includes('super_admin') ?? false;
  const isPrepClosed = day?.kind === 'prep' && !prepMarkingOpen(now, day.on, isSuperAdmin);

  const reload = useCallback(async () => {
    if (schoolYearId === '' || window.kind === null || window.on === null) {
      setDay(null);
      setReady(true);
      return;
    }

    if (window.kind === 'sunday') {
      const records = await repository.listSundayAttendance(schoolYearId, window.on);
      setDay({
        kind: 'sunday',
        on: window.on,
        session: null,
        status: new Map(records.map((row) => [row.profileId, row.status])),
        roomRecords: new Map(),
        onlineIds: new Set(),
      });
      setReady(true);
      return;
    }

    // Prep needs a session on that date; without one there is nothing to mark against. Found by the
    // date with its records and passes alongside, rather than by listing the year's sessions first
    // and asking for those once the day's was known.
    const prepDay = await repository.getPrepDay(schoolYearId, window.on);
    if (prepDay === null) {
      setDay(null);
      setReady(true);
      return;
    }

    const { session, attendance: records, passes } = prepDay;

    setDay({
      kind: 'prep',
      on: window.on,
      session,
      status: new Map(records.map((row) => [row.profileId, row.status])),
      roomRecords: new Map(
        records
          .filter((row) => row.source === 'webhook' || row.source === 'self_checkin')
          .map((row): [Uuid, RoomRecord] => [
            row.profileId,
            { status: row.status, minutes: row.minutesPresent },
          ]),
      ),
      onlineIds: new Set(passes.map((pass) => pass.profileId)),
    });
    setReady(true);
  }, [repository, schoolYearId, window]);

  useEffect(() => {
    // A different day is a different register: say it is loading rather than show the last one's.
    setReady(false);
    void reload();
  }, [reload]);

  const markable = useCallback(
    (profileId: Uuid, isAlwaysRemote: boolean): WorkerMarkable => {
      if (day === null) return NOT_MARKABLE;
      if (day.kind === 'sunday') return { ...NOT_MARKABLE, canMark: true };

      const result = prepMarkable({
        isAlwaysRemote,
        isAttendingOnline: day.onlineIds.has(profileId),
        isCombined: day.session?.mode === 'combined',
        isClosed: isPrepClosed,
      });

      return {
        canMark: result.canMark,
        reason: result.block === null ? null : PREP_MARK_BLOCK_MESSAGE[result.block],
        isOnline: result.online !== null,
        onlineNote: result.online === null ? null : PREP_ONLINE_NOTE[result.online],
        roomRecord: day.roomRecords.get(profileId) ?? null,
      };
    },
    [day, isPrepClosed],
  );

  const mark = useCallback(
    async (profileId: Uuid, status: AttendanceStatus) => {
      if (day === null) return;

      if (day.kind === 'sunday') {
        await repository.markSundayAttendance(schoolYearId, profileId, day.on, status);
        return;
      }
      if (day.session === null) return;
      await repository.markPrepAttendance(day.session.id, profileId, status);
    },
    [repository, schoolYearId, day],
  );

  return {
    day,
    isReady,
    reload,
    markable,
    mark,
    closedMessage: isPrepClosed ? PREP_MARKING_CLOSED_MESSAGE : null,
  };
}
