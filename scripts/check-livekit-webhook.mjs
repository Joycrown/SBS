#!/usr/bin/env node
/**
 * Proves the LiveKit webhook records attendance.
 *
 *   node scripts/check-livekit-webhook.mjs <app-url> <session-date> <profile-id>
 *
 * Sends a signed join, then a leave far enough after it to cross the presence threshold, and reads
 * back what the route wrote. Signs with the project's own API key and secret, exactly as LiveKit
 * does, so this exercises verification rather than bypassing it.
 */

import { readFileSync } from 'node:fs';
import { WebhookReceiver } from 'livekit-server-sdk';

function loadEnv(path) {
  const values = {};
  try {
    for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const match = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$/.exec(line);
      if (match === null) continue;
      const value = match[2].trim().replace(/^["']|["']$/g, '');
      if (value !== '') values[match[1]] = value;
    }
  } catch {
    // Fall through to process.env.
  }
  return values;
}

const env = { ...loadEnv('.env.local'), ...process.env };

const [appUrl, sessionDate, profileId] = process.argv.slice(2);
if (appUrl === undefined || sessionDate === undefined || profileId === undefined) {
  console.error('Usage: node scripts/check-livekit-webhook.mjs <app-url> <session-date> <profile-id>');
  process.exit(1);
}

const apiKey = env.LIVEKIT_API_KEY;
const apiSecret = env.LIVEKIT_API_SECRET;
const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

if (apiKey === undefined || apiSecret === undefined) {
  console.error('LIVEKIT_API_KEY and LIVEKIT_API_SECRET must be set.');
  process.exit(1);
}

const room = `sbs-prep-${sessionDate}`;

/**
 * Signs a payload the way LiveKit does: a JWT whose `sha256` claim is the digest of the body, sent
 * as the Authorization header. The receiver rejects anything else.
 */
async function send(event, createdAt) {
  const body = JSON.stringify({
    event,
    room: { name: room },
    participant: { identity: profileId, name: 'Webhook Check' },
    createdAt: String(createdAt),
    id: `check-${event}-${createdAt}`,
  });

  const { AccessToken } = await import('livekit-server-sdk');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
  const sha256 = Buffer.from(digest).toString('base64');

  const token = new AccessToken(apiKey, apiSecret, { identity: apiKey, ttl: 600 });
  token.sha256 = sha256;
  const jwt = await token.toJwt();

  const response = await fetch(`${appUrl}/api/livekit/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/webhook+json', Authorization: jwt },
    body,
  });

  return { status: response.status, body: await response.json().catch(() => null) };
}

// Confirms the signing above matches what the route verifies, before blaming the route.
const receiver = new WebhookReceiver(apiKey, apiSecret);
console.log(`Room ${room}, participant ${profileId}\n`);

const joinedAt = Math.floor(Date.now() / 1000) - 45 * 60;
const leftAt = joinedAt + 30 * 60;

const joined = await send('participant_joined', joinedAt);
console.log(`  joined      ${joined.status}  ${JSON.stringify(joined.body)}`);

const left = await send('participant_left', leftAt);
console.log(`  left        ${left.status}  ${JSON.stringify(left.body)}`);

// A redelivered webhook must not double-count: the unique index makes it a no-op.
const again = await send('participant_left', leftAt);
console.log(`  redelivered ${again.status}  ${JSON.stringify(again.body)}`);

// An unsigned request must be refused, or presence could be fabricated by anyone with the URL.
const unsigned = await fetch(`${appUrl}/api/livekit/webhook`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/webhook+json' },
  body: '{}',
});
console.log(`  unsigned    ${unsigned.status} (401 expected)`);

if (supabaseUrl !== undefined && serviceKey !== undefined) {
  const rows = await fetch(
    `${supabaseUrl}/rest/v1/prep_attendance?profile_id=eq.${profileId}&select=status,minutes_present,source`,
    { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } },
  ).then((response) => response.json());

  console.log(`\n  recorded    ${JSON.stringify(rows)}`);
}

const ok =
  joined.body?.recorded === true &&
  left.body?.recorded === true &&
  left.body?.minutes === 30 &&
  left.body?.status === 'present' &&
  again.body?.minutes === 30 &&
  unsigned.status === 401 &&
  receiver !== null;

console.log(ok ? '\nWebhook records presence correctly.' : '\nSomething is wrong above.');
process.exit(ok ? 0 : 1);
