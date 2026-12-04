import {
  absenceLetter,
  classWelcomeLetter,
  visitorFollowUpLetter,
  visitorWelcomeLetter,
  workforceAbsenceLetter,
  type AbsenceStage,
  type WorkforceAbsenceMoment,
  type WorkforceDay,
} from '@/lib/email/pastoral';
import {
  accountReadyEmail,
  lastFreeThursdayEmail,
  passApprovedEmail,
  passDeclinedEmail,
  passwordResetEmail,
  prepLinkEmail,
  type PrepLinkReason,
} from '@/lib/email/transactional';
import type { EmailMessage } from '@/lib/email/send';

const TO = 'preview@example.com';
const THURSDAY = '3 September 2026';

/** Written surname-first on purpose, so the preview shows the greeting finding "Grace". */
const WORKER = { to: TO, fullName: 'Adeyemi Grace', surname: 'Adeyemi' };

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
  'account-ready': () => accountReadyEmail({ ...WORKER, phone: '08030000002' }),
  'prep-link-always-remote': () => prepLink('always_remote'),
  'prep-link-free-thursday': () => prepLink('free_thursday'),
  'prep-link-extra-pass': () => prepLink('extra_pass'),
  'prep-link-combined': () => prepLink('combined'),
  'pass-approved': () => passApprovedEmail({ ...WORKER, sessionDate: THURSDAY }),
  'pass-declined-with-reason': () =>
    passDeclinedEmail({
      ...WORKER,
      sessionDate: THURSDAY,
      reason: 'We need everyone in the room this week for the new quarter’s outline.',
    }),
  'pass-declined-without-reason': () => passDeclinedEmail({ ...WORKER, sessionDate: THURSDAY }),
  'password-reset': () =>
    passwordResetEmail({ to: TO, actionUrl: 'https://example.com/reset-password#sample' }),
  'last-free-thursday': () => lastFreeThursdayEmail({ ...WORKER, allowance: 5 }),
  'workforce-thursday-first': () => workforce('thursday', 'first'),
  'workforce-thursday-repeated': () => workforce('thursday', 'repeated'),
  'workforce-sunday-first': () => workforce('sunday', 'first'),
  'workforce-sunday-repeated': () => workforce('sunday', 'repeated'),
  'visitor-welcome-invited': () =>
    visitorWelcomeLetter({
      to: TO,
      firstName: 'Titilayo',
      className: 'Adults 2',
      visitDate: '6 September 2026',
      invitedBy: 'Sister Bisi Oladipo',
    }),
  'visitor-welcome': () =>
    visitorWelcomeLetter({
      to: TO,
      firstName: 'Emeka',
      className: 'Youths 1',
      visitDate: '6 September 2026',
    }),
  'visitor-follow-up': () => visitorFollowUpLetter({ to: TO, firstName: 'Titilayo' }),
  'class-welcome': () =>
    classWelcomeLetter({ to: TO, firstName: 'Titilayo', className: 'Adults 2' }),
};

function absence(stage: AbsenceStage): EmailMessage {
  return absenceLetter({ to: TO, firstName: 'Adebayo', stage });
}

function prepLink(reason: PrepLinkReason): EmailMessage {
  return prepLinkEmail({
    ...WORKER,
    sessionDate: THURSDAY,
    sessionOn: '2026-09-03',
    reason,
    allowance: 5,
  });
}

function workforce(day: WorkforceDay, moment: WorkforceAbsenceMoment): EmailMessage {
  return workforceAbsenceLetter({ to: TO, firstName: 'Tunde', day, moment });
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
