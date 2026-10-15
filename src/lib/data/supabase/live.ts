import type { DateOnly } from '@/lib/data/types';
import type { LiveAttendanceHandlers, LiveClassCount } from '@/lib/data/repository';
import { embedded, RepositoryError, type Client } from '@/lib/supabase/typed';

/**
 * The live page's counts, through `live_sunday_attendance`.
 *
 * A function rather than a query: RLS limits a teacher to their own class's register, and this page
 * is meant to show them the whole school. The function returns numbers only (0021_live_attendance).
 */
export async function getLiveAttendance(client: Client, on: DateOnly): Promise<LiveClassCount[]> {
  const { data, error } = await client.rpc('live_sunday_attendance', { p_session_date: on });

  if (error !== null) throw new RepositoryError('Loading live attendance', error);

  return embedded<
    Array<{
      class_id: string;
      class_name: string;
      category_name: string;
      enrolled: number;
      marked: number;
      attended: number;
      visitors: number;
    }>
  >(data ?? []).map((row) => ({
    classId: row.class_id,
    className: row.class_name,
    categoryName: row.category_name,
    enrolled: row.enrolled,
    marked: row.marked,
    attended: row.attended,
    visitors: row.visitors,
  }));
}

/** Numbers each subscription's topic; see `watchLiveAttendance`. */
let subscriptions = 0;

/**
 * Watches the pulse row for one Sunday, which a trigger touches whenever a mark for it changes.
 *
 * The register itself cannot be watched: realtime applies RLS per subscriber, so a teacher would
 * only ever hear about their own class.
 *
 * Every subscription gets a topic of its own. `channel()` hands back any existing channel with the
 * same topic, and removing one finishes asynchronously — so a screen remounting at once, as Strict
 * Mode does, would be given the channel still closing and throw on adding its listener.
 */
export function watchLiveAttendance(
  client: Client,
  on: DateOnly,
  handlers: LiveAttendanceHandlers,
): () => void {
  subscriptions += 1;

  const channel = client
    .channel(`live-attendance:${on}:${subscriptions}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'live_attendance_pulse',
        filter: `session_date=eq.${on}`,
      },
      () => handlers.onChange(),
    )
    .subscribe((status) => handlers.onConnectionChange(status === 'SUBSCRIBED'));

  return () => {
    void client.removeChannel(channel);
  };
}
