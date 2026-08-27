import { publicEnv, required, serverEnv } from '@/lib/config/env';
import type { DateOnly } from '@/lib/data/types';

export interface LiveKitConfig {
  url: string;
  apiKey: string;
  apiSecret: string;
}

/**
 * Webhooks are signed with the same API key and secret that mint join tokens: LiveKit issues no
 * separate webhook credential. Configuring the webhook is a dashboard step, not another variable.
 */
export function liveKitConfig(): LiveKitConfig {
  const pub = publicEnv();
  const server = serverEnv();
  const feature = 'The prep class audio room';

  return {
    url: required(feature, 'NEXT_PUBLIC_LIVEKIT_URL', pub.NEXT_PUBLIC_LIVEKIT_URL),
    apiKey: required(feature, 'LIVEKIT_API_KEY', server.LIVEKIT_API_KEY),
    apiSecret: required(feature, 'LIVEKIT_API_SECRET', server.LIVEKIT_API_SECRET),
  };
}

/**
 * One room per Thursday, named from the date so a session is idempotent: a reconnecting worker
 * rejoins the same room rather than creating a second one.
 */
export function prepRoomName(sessionDate: DateOnly): string {
  return `sbs-prep-${sessionDate}`;
}

/** Token lifetime. Long enough for a 200-minute combined session with room to spare. */
export const TOKEN_TTL_SECONDS = 4 * 60 * 60;

/**
 * Every participant may publish audio: the PRD requires that anyone can unmute and speak.
 * Nobody may publish video or share a screen, which keeps bandwidth and cost on the audio tier.
 */
export const PARTICIPANT_GRANTS = {
  canPublish: true,
  canSubscribe: true,
  canPublishData: false,
} as const;

export const ALLOWED_SOURCES = ['microphone'] as const;
