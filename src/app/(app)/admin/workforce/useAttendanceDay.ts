'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { getRepository } from '@/lib/data/provider';
import type { AttendanceStatus, PrepSession, Uuid } from '@/lib/data/types';
import { TODAY } from '@/lib/domain/clock';
import {
  markableToday,
  prepMarkable,
  PREP_MARK_BLOCK_MESSAGE,
  type MarkableKind,
} from '@/lib/domain/attendanceWindow';

/**
 * Everything about the day being marked, loaded once for the whole Workforce screen.
 *
 * The marking panel, each worker's card and the grant action all need the same Thursday: its
 * session, who already has a record, and who is attending online. Fetching that per component meant
 * three copies of the same queries and three reloads after one write.
 */
export interface AttendanceDay {
  kind: MarkableKind;
  /** The date being marked, always today. */
  on: string;
  /** Null on a Sunday: only prep is tied to a session row. */
  session: PrepSession | null;
  status: Map<Uuid, AttendanceStatus>;
  /** Whose presence the room measures, so a hand-entry must not overwrite it. */
  measuredByRoom: Set<Uuid>;
  /** Attending online this Thursday, by their own claim or an administrator's grant. */
  onlineIds: Set<Uuid>;
}

export interface AttendanceDayState {
  /** Null when today is neither a Thursday nor a Sunday. */
  day: AttendanceDay | null;
  isReady: boolean;
  reload: () => Promise<void>;
  /** Whether this worker can be marked by hand today, and why not when they cannot. */
  markable: (profileId: Uuid, isAlwaysRemote: boolean) => { canMark: boolean; reason: string | null };
  mark: (profileId: Uuid, status: AttendanceStatus) => Promise<void>;
}

export function useAttendanceDay(schoolYearId: string): AttendanceDayState {
  const repository = useMemo(() => getRepository(), []);
  const [day, setDay] = useState<AttendanceDay | null>(null);
  const [isReady, setReady] = useState(false);

  const window = useMemo(() => markableToday(TODAY), []);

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
        measuredByRoom: new Set(),
        onlineIds: new Set(),
      });
      setReady(true);
      return;
    }

    // Prep needs a session on today's date; without one there is nothing to mark against.
    const sessions = await repository.listPrepSessions(schoolYearId);
    const session = sessions.find((candidate) => candidate.sessionDate === window.on) ?? null;
    if (session === null) {
      setDay(null);
      setReady(true);
      return;
    }

    const [records, passes] = await Promise.all([
      repository.listPrepAttendance(session.id),
      repository.listPassRequests(session.id),
    ]);

    setDay({
      kind: 'prep',
      on: window.on,
      session,
      status: new Map(records.map((row) => [row.profileId, row.status])),
      measuredByRoom: new Set(
        records
          .filter((row) => row.source === 'webhook' || row.source === 'self_checkin')
          .map((row) => row.profileId),
      ),
      onlineIds: new Set(passes.map((pass) => pass.profileId)),
    });
    setReady(true);
  }, [repository, schoolYearId, window]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const markable = useCallback(
    (profileId: Uuid, isAlwaysRemote: boolean) => {
      if (day === null) return { canMark: false, reason: null };
      if (day.kind === 'sunday') return { canMark: true, reason: null };

      const result = prepMarkable({
        isAlwaysRemote,
        // A combined session puts the whole workforce online, so nobody is marked by hand.
        isAttendingOnline: day.session?.mode === 'combined' || day.onlineIds.has(profileId),
        recordedByRoom: day.measuredByRoom.has(profileId),
      });

      return {
        canMark: result.canMark,
        reason: result.block === null ? null : PREP_MARK_BLOCK_MESSAGE[result.block],
      };
    },
    [day],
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

  return { day, isReady, reload, markable, mark };
}
