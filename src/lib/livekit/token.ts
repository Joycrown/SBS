import { AccessToken, TrackSource, WebhookReceiver } from 'livekit-server-sdk';
import type { DateOnly, Uuid } from '@/lib/data/types';
import { liveKitConfig, prepRoomName, TOKEN_TTL_SECONDS } from './config';

export interface JoinTokenInput {
  profileId: Uuid;
  fullName: string;
  sessionDate: DateOnly;
}

/**
 * Mints a join token for one worker and one Thursday. Eligibility is decided before this is
 * called: holding a token is proof of permission, so the caller must have checked it.
 *
 * The identity is the profile id, which is how a webhook attributes presence back to a worker.
 */
export async function createJoinToken(input: JoinTokenInput): Promise<{
  token: string;
  url: string;
  room: string;
}> {
  const config = liveKitConfig();
  const room = prepRoomName(input.sessionDate);

  const token = new AccessToken(config.apiKey, config.apiSecret, {
    identity: input.profileId,
    name: input.fullName,
    ttl: TOKEN_TTL_SECONDS,
  });

  token.addGrant({
    room,
    roomJoin: true,
    // Anyone may speak, per the PRD. Microphone only keeps usage on the audio tier.
    canPublish: true,
    canSubscribe: true,
    canPublishData: false,
    canPublishSources: [TrackSource.MICROPHONE],
  });

  return { token: await token.toJwt(), url: config.url, room };
}

let receiver: WebhookReceiver | null = null;

function webhookReceiver(): WebhookReceiver {
  if (receiver !== null) return receiver;

  const config = liveKitConfig();
  receiver = new WebhookReceiver(config.apiKey, config.apiSecret);
  return receiver;
}

export interface PresenceEvent {
  kind: 'joined' | 'left';
  room: string;
  profileId: Uuid;
  at: Date;
}

/**
 * Verifies the signature and reduces the payload to what attendance needs. An unsigned or
 * tampered request throws, so presence cannot be fabricated by anyone who finds the URL.
 */
export async function readPresenceEvent(
  body: string,
  authHeader: string | null,
): Promise<PresenceEvent | null> {
  if (authHeader === null) throw new Error('Missing LiveKit signature');

  const event = await webhookReceiver().receive(body, authHeader);

  const kind =
    event.event === 'participant_joined'
      ? 'joined'
      : event.event === 'participant_left'
        ? 'left'
        : null;

  // Room lifecycle events are legitimate but carry no attendance meaning.
  if (kind === null) return null;

  const identity = event.participant?.identity;
  const room = event.room?.name;
  if (identity === undefined || room === undefined) return null;

  return {
    kind,
    room,
    profileId: identity,
    at: new Date(Number(event.createdAt ?? 0) * 1000),
  };
}

/** Recovers the session date from a room name, so a webhook can find the right prep session. */
export function sessionDateFromRoom(room: string): DateOnly | null {
  const match = /^sbs-prep-(\d{4}-\d{2}-\d{2})$/.exec(room);
  return match?.[1] ?? null;
}
