import { absenceLetter, type AbsenceStage } from '@/lib/email/pastoral';
import {
  accountReadyEmail,
  passApprovedEmail,
  passDeclinedEmail,
  passwordResetEmail,
  prepLinkEmail,
} from '@/lib/email/transactional';
import type { EmailMessage } from '@/lib/email/send';

/**
 * Renders any template in the browser so copy and layout can be reviewed without sending. The
 * index doubles as the list of what exists. Development only.
 */
const SAMPLES: Record<string, () => EmailMessage> = {
  'absence-1': () => absence(1),
  'absence-2': () => absence(2),
  'absence-3': () => absence(3),
  'absence-4': () => absence(4),
  'absence-5': () => absence(5),
  'pass-approved': () =>
    passApprovedEmail({
      to: 'preview@example.com',
      fullName: 'Grace Adeyemi',
      sessionDate: '3 September 2026',
    }),
  'pass-declined': () =>
    passDeclinedEmail({
      to: 'preview@example.com',
      fullName: 'Grace Adeyemi',
      sessionDate: '3 September 2026',
      reason: 'We need everyone in the room this week.',
    }),
  'account-ready': () =>
    accountReadyEmail({
      to: 'preview@example.com',
      fullName: 'Grace Adeyemi',
      phone: '08030000002',
    }),
  'prep-link': () =>
    prepLinkEmail({
      to: 'preview@example.com',
      fullName: 'Grace Adeyemi',
      sessionDate: '3 September 2026',
      isAlwaysRemote: false,
    }),
  'password-reset': () =>
    passwordResetEmail({
      to: 'preview@example.com',
      actionUrl: 'https://example.com/reset-password#sample',
    }),
};

function absence(stage: AbsenceStage): EmailMessage {
  return absenceLetter({ to: 'preview@example.com', firstName: 'Adebayo', stage });
}

/*
 * Reachable in every environment, production included.
 *
 * Nothing here sends: each template is composed from the hardcoded sample data above and returned as
 * HTML or text. There is no recipient, no Resend call and no record touched, so the worst a reader
 * can do is see what a letter looks like — which is the point of it.
 */
export function GET(request: Request): Response {
  const { searchParams } = new URL(request.url);
  const name = searchParams.get('template');

  if (name === null) return index();

  const build = SAMPLES[name];
  if (build === undefined) return new Response(`Unknown template: ${name}`, { status: 404 });

  const message = build();
  const isText = searchParams.get('format') === 'text';

  return new Response(isText ? message.text : message.html, {
    headers: {
      'Content-Type': isText ? 'text/plain; charset=utf-8' : 'text/html; charset=utf-8',
    },
  });
}

function index(): Response {
  const links = Object.keys(SAMPLES)
    .map(
      (key) =>
        `<li style="margin:0 0 10px"><a href="?template=${key}" style="color:#240C6C">${key}</a>
         <a href="?template=${key}&format=text" style="margin-left:10px;font-size:13px;color:#767676">text</a></li>`,
    )
    .join('\n');

  return new Response(
    `<!doctype html><html><body style="font-family:system-ui;padding:40px;background:#f4f4f2">
      <h1 style="font-size:18px;color:#240C6C">Email templates</h1>
      <ul style="list-style:none;padding:0;margin:24px 0 0">${links}</ul>
    </body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  );
}
