import { serviceClient } from '@/lib/supabase/clients';
import { presenceOutcome } from '@/lib/domain/presence';
import { readPresenceEvent, sessionDateFromRoom } from '@/lib/livekit/token';

/**
 * Records prep attendance from LiveKit join and leave events.
 *
 * This is the authoritative source for the presence rule: the browser timer is display only, so a
 * participant cannot inflate their own minutes. The signature is verified before anything is
 * written, so knowing the URL is not enough to fabricate presence.
 *
 * Writes with the service role. There is no user session on a webhook, and the events must land
 * even for a worker whose own policies would not let them write their attendance.
 */
export async function POST(request: Request): Promise<Response> {
  const body = await request.text();
  const signature = request.headers.get('authorization');

  let event;
  try {
    event = await readPresenceEvent(body, signature);
  } catch (error) {
    // A bad signature is not a server fault, and must not be retried.
    return Response.json(
      { error: error instanceof Error ? error.message : 'Invalid signature' },
      { status: 401 },
    );
  }

  // Room lifecycle events are legitimate but carry no attendance meaning.
  if (event === null) return Response.json({ ok: true, ignored: true });

  const sessionDate = sessionDateFromRoom(event.room);
  if (sessionDate === null) {
    // A room outside our naming scheme is not ours to record against.
    return Response.json({ ok: true, ignored: true });
  }

  const client = serviceClient();

  const { data: session } = await client
    .from('prep_sessions')
    .select('id, school_year_id')
    .eq('session_date', sessionDate)
    .maybeSingle();

  if (session === null) return Response.json({ ok: true, ignored: true });

  const prepSessionId = (session as { id: string }).id;

  // The unique index makes a redelivered webhook a no-op rather than a duplicate span.
  const inserted = await client.from('prep_presence_events').insert({
    prep_session_id: prepSessionId,
    profile_id: event.profileId,
    kind: event.kind,
    occurred_at: event.at.toISOString(),
  });

  // 23505 is a duplicate, which is expected; anything else is worth surfacing so LiveKit retries.
  if (inserted.error !== null && inserted.error.code !== '23505') {
    return Response.json({ error: inserted.error.message }, { status: 500 });
  }

  /*
   * A hand mark is final. It is made when the room got someone wrong — most often a "left" event that
   * never arrived — and recomputing from the same incomplete events would put the mistake straight
   * back. The event above is still kept, so what the room saw stays on record.
   */
  const { data: existing } = await client
    .from('prep_attendance')
    .select('source')
    .eq('prep_session_id', prepSessionId)
    .eq('profile_id', event.profileId)
    .maybeSingle();

  if ((existing as { source: string } | null)?.source === 'manual') {
    return Response.json({ ok: true, recorded: false, kept: 'manual' });
  }

  const { data: events } = await client
    .from('prep_presence_events')
    .select('kind, occurred_at')
    .eq('prep_session_id', prepSessionId)
    .eq('profile_id', event.profileId);

  const outcome = presenceOutcome(
    ((events ?? []) as Array<{ kind: 'joined' | 'left'; occurred_at: string }>).map((row) => ({
      kind: row.kind,
      at: new Date(row.occurred_at),
    })),
    new Date(),
  );

  // Recomputed from the whole event stream rather than incremented, so a redelivered or
  // out-of-order webhook converges on the same total instead of drifting.
  const saved = await client.from('prep_attendance').upsert(
    {
      prep_session_id: prepSessionId,
      profile_id: event.profileId,
      status: outcome.isPresent ? 'present' : 'absent',
      minutes_present: outcome.minutes,
      source: 'webhook',
      marked_by: null,
    },
    { onConflict: 'prep_session_id,profile_id' },
  );

  if (saved.error !== null) {
    return Response.json({ error: saved.error.message }, { status: 500 });
  }

  return Response.json({
    ok: true,
    recorded: true,
    kind: event.kind,
    minutes: outcome.minutes,
    status: outcome.isPresent ? 'present' : 'absent',
  });
}
