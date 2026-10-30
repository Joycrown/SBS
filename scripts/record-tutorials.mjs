#!/usr/bin/env node
/**
 * Records the workforce how-to videos from the running app:
 *
 *   npm run record:tutorials                       every flow
 *   npm run record:tutorials -- add-visitor        only the flows named, by slug
 *   npm run record:tutorials -- --headed           with the browser on screen, to watch or debug
 *
 * Each flow is driven in a phone-sized Chrome against APP_URL, signed in as the demo teacher in
 * DEMO_PHONE and DEMO_PASSWORD, and encoded by FFmpeg into tutorials/NN-<slug>.mp4: 1080×1920, the
 * phone screen above a caption band, ready to post to a WhatsApp group.
 *
 * It really does what it shows — a student is enrolled, a register is marked, a visitor is saved —
 * so run it against the staging project with a demo class of made-up students, never production.
 * When a screen changes, run it again; a flow that can no longer find its way leaves a screenshot
 * of where it stopped beside the videos.
 */

import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';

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

const BASE_URL = (env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const DEMO_PHONE = env.DEMO_PHONE;
const DEMO_PASSWORD = env.DEMO_PASSWORD;
const OUT_DIR = resolve('tutorials');

/** Phone-sized, at twice the density so small text survives being scaled into the frame. */
const PHONE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};

/*
 * The finished frame: the phone screen scaled to 720 wide and centred on the brand purple, with the
 * caption band in the space beneath it. Caption text is centred in that band.
 */
const BRAND = '#240C6C';
const FRAME = { width: 1080, height: 1920, screenWidth: 720, top: 56 };
const SCREEN_HEIGHT = Math.round(
  (FRAME.screenWidth * PHONE.viewport.height) / PHONE.viewport.width,
);
const CAPTION_Y = Math.round((FRAME.top + SCREEN_HEIGHT + FRAME.height) / 2);

// Paced for someone watching on a phone, possibly for the first time.
const TITLE_MS = 3000;
const READ_MS = 1700;
const TAP_LEAD_MS = 450;
const SETTLE_MS = 700;
const TYPE_DELAY_MS = 110;
const HOLD_MS = 3500;

/**
 * Copy that only testing deployments show, hidden so the video teaches what workforce will see.
 * Staging runs with open marking; in production the register closes at 10:15 on the Sunday.
 */
const HIDDEN_TEXT = ['Open marking is on here'];

const PEOPLE = [
  { first: 'Tolulope', gender: 'Female' },
  { first: 'Damilola', gender: 'Female' },
  { first: 'Adaeze', gender: 'Female' },
  { first: 'Funmilayo', gender: 'Female' },
  { first: 'Opeyemi', gender: 'Female' },
  { first: 'Ifeoluwa', gender: 'Female' },
  { first: 'Babajide', gender: 'Male' },
  { first: 'Chinedu', gender: 'Male' },
  { first: 'Oluwaseun', gender: 'Male' },
  { first: 'Ayodele', gender: 'Male' },
  { first: 'Kayode', gender: 'Male' },
  { first: 'Emeka', gender: 'Male' },
];
const SURNAMES = [
  'Bamidele',
  'Ogunleye',
  'Adesanya',
  'Okonkwo',
  'Akinwale',
  'Olatunji',
  'Fasanmi',
  'Ajayi',
  'Oyelaran',
  'Adeyemo',
];

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

/**
 * A made-up person for one run. Random rather than fixed because a full name can only be enrolled
 * once, so a fixed name would be refused from the second run on.
 */
function demoPerson() {
  const person = pick(PEOPLE);
  const surname = pick(SURNAMES);
  return { ...person, surname, fullName: `${person.first} ${surname}` };
}

function demoPhone() {
  return `0803555${String(Math.floor(Math.random() * 10_000)).padStart(4, '0')}`;
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Runs inside every page: the tap marker, and hiding what production never shows. */
function installOverlay(hiddenText) {
  window.__tutorialTap = (x, y) => {
    const marker = document.createElement('div');
    marker.style.cssText = [
      'position:fixed',
      `left:${x - 24}px`,
      `top:${y - 24}px`,
      'width:48px',
      'height:48px',
      'border-radius:50%',
      'background:rgba(15,23,42,0.28)',
      'border:3px solid #fff',
      'box-shadow:0 0 0 2px rgba(15,23,42,0.35)',
      'z-index:2147483647',
      'pointer-events:none',
      'transition:transform 450ms ease-out,opacity 450ms ease-out',
    ].join(';');
    document.documentElement.appendChild(marker);
    setTimeout(() => {
      marker.style.transform = 'scale(1.6)';
      marker.style.opacity = '0';
    }, 500);
    setTimeout(() => marker.remove(), 1000);
  };

  const hide = () => {
    for (const element of document.querySelectorAll('p')) {
      if (hiddenText.some((text) => element.textContent?.startsWith(text))) {
        element.style.display = 'none';
      }
    }
  };

  document.addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    // The Next.js dev badge, which would otherwise sit in the corner of every frame.
    style.textContent = 'nextjs-portal { display: none !important; }';
    document.head.appendChild(style);
    hide();
    new MutationObserver(hide).observe(document.body, { childList: true, subtree: true });
  });
}

/**
 * Captures the page through Chrome's screencast rather than Playwright's video recorder, which
 * re-encodes at a low bitrate and blurs small text. Frames only arrive when the screen changes, so
 * each keeps its arrival time and is held on screen until the next.
 */
async function startCapture(page, dir) {
  const frames = [];
  const session = await page.context().newCDPSession(page);

  session.on('Page.screencastFrame', ({ data, sessionId }) => {
    const file = `f${String(frames.length).padStart(6, '0')}.jpg`;
    writeFileSync(join(dir, file), Buffer.from(data, 'base64'));
    frames.push({ file, at: Date.now() / 1000 });
    // Chrome sends nothing further until each frame is acknowledged.
    session.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });

  await session.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 92,
    maxWidth: PHONE.viewport.width * PHONE.deviceScaleFactor,
    maxHeight: PHONE.viewport.height * PHONE.deviceScaleFactor,
  });

  return {
    frames,
    async stop() {
      const endAt = Date.now() / 1000;
      await session.send('Page.stopScreencast').catch(() => {});
      return endAt;
    },
  };
}

/** Timed captions, in wall-clock seconds so they line up with the frames' arrival times. */
class Captions {
  lines = [];

  say(text) {
    const now = Date.now() / 1000;
    this.close(now);
    this.lines.push({ text, from: now, to: null });
  }

  close(at) {
    const last = this.lines.at(-1);
    if (last !== undefined && last.to === null) last.to = at;
  }

  toAss(origin, endAt) {
    this.close(endAt);

    const time = (seconds) => {
      const cs = Math.round(Math.max(0, seconds - origin) * 100);
      const h = Math.floor(cs / 360_000);
      const m = String(Math.floor(cs / 6000) % 60).padStart(2, '0');
      const s = String(Math.floor(cs / 100) % 60).padStart(2, '0');
      return `${h}:${m}:${s}.${String(cs % 100).padStart(2, '0')}`;
    };

    return [
      '[Script Info]',
      'ScriptType: v4.00+',
      `PlayResX: ${FRAME.width}`,
      `PlayResY: ${FRAME.height}`,
      'WrapStyle: 0',
      'ScaledBorderAndShadow: yes',
      '',
      '[V4+ Styles]',
      'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
      'Style: Caption,Segoe UI,54,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,5,90,90,0,1',
      '',
      '[Events]',
      'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
      ...this.lines.map(
        (line) =>
          `Dialogue: 0,${time(line.from)},${time(line.to)},Caption,,0,0,0,,{\\pos(${FRAME.width / 2},${CAPTION_Y})}${line.text.replace(/[{}]/g, '')}`,
      ),
      '',
    ].join('\n');
  }
}

/** The verbs every flow is written in: caption first, then the action it describes. */
function director(page, captions) {
  async function mark(locator) {
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    if (box !== null) {
      await page.evaluate(([x, y]) => window.__tutorialTap?.(x, y), [
        box.x + box.width / 2,
        box.y + box.height / 2,
      ]);
    }
    await page.waitForTimeout(TAP_LEAD_MS);
  }

  return {
    page,

    async say(text) {
      captions.say(text);
      await page.waitForTimeout(READ_MS);
    },

    async tap(locator) {
      await locator.waitFor({ state: 'visible' });
      await mark(locator);
      await locator.click();
      await page.waitForTimeout(SETTLE_MS);
    },

    async type(locator, text) {
      await this.tap(locator);
      await locator.fill('');
      await locator.pressSequentially(text, { delay: TYPE_DELAY_MS });
      await page.waitForTimeout(SETTLE_MS);
    },

    // A native picker opens outside the page and never reaches the screencast, so the option is
    // chosen directly, with the marker showing where.
    async choose(locator, label) {
      await locator.waitFor({ state: 'visible' });
      await mark(locator);
      await locator.selectOption({ label });
      await page.waitForTimeout(SETTLE_MS);
    },

    /** Scrolls smoothly, so the viewer sees where on the page the next thing is. */
    async scrollTo(locator) {
      await locator.evaluate((element) =>
        element.scrollIntoView({ behavior: 'smooth', block: 'center' }),
      );
      await page.waitForTimeout(900);
    },

    async pause(ms = SETTLE_MS) {
      await page.waitForTimeout(ms);
    },
  };
}

async function titleCard(page, title) {
  await page.setContent(`<!doctype html>
<html><body style="margin:0;height:100vh;box-sizing:border-box;padding:40px 32px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center;background:${BRAND};color:#fff;font-family:'Segoe UI',system-ui,sans-serif">
  <img src="${BASE_URL}/images/GofamintLogo.png" alt="" width="72" height="72" style="background:#fff;border-radius:50%;padding:6px">
  <p style="margin:12px 0 0;font-size:13px;letter-spacing:.14em;text-transform:uppercase;opacity:.75">Sunday Bible School</p>
  <h1 style="margin:0;font-size:34px;line-height:1.15">${title}</h1>
  <p style="margin:0;font-size:16px;opacity:.85">A step-by-step guide for class workforce</p>
</body></html>`);
  await page.waitForTimeout(TITLE_MS);
}

async function openClass(d) {
  await d.page.goto(`${BASE_URL}/class`);
  const path = new URL(d.page.url()).pathname;
  if (path !== '/class') {
    throw new Error(`/class sent the demo account to ${path}. Is it assigned to a class?`);
  }
  await d.page.getByRole('button', { name: 'Open navigation' }).waitFor();
  await d.pause(1200);
}

async function openFromMenu(d, label) {
  await d.say('Tap the menu button at the top left');
  await d.tap(d.page.getByRole('button', { name: 'Open navigation' }));
  await d.say(`Tap ${label}`);
  await d.tap(
    d.page.getByLabel('Main navigation').getByRole('link', { name: label, exact: true }),
  );
}

async function signIn(d) {
  const { page } = d;
  await page.goto(`${BASE_URL}/login`);
  const submit = page.getByRole('button', { name: 'Sign in' });
  await submit.waitFor();

  await d.say('Enter the phone number the church has for you');
  await d.type(page.getByLabel(/^Phone number/), DEMO_PHONE);
  await d.say('Your first password is your surname, spelt as it is on the roster');
  await d.type(page.getByLabel(/^Password/), DEMO_PASSWORD);
  await d.say('Tap Sign in');
  await d.tap(submit);

  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
  await page.getByRole('button', { name: 'Open navigation' }).waitFor();
  await d.say('You are signed in');
  await d.pause(1200);

  await openFromMenu(d, 'Your account');
  const heading = page.getByText('Change your password', { exact: true });
  await heading.waitFor();
  await d.scrollTo(heading);
  await d.say('Change your password here, to one only you know');
}

async function addStudent(d) {
  const { page } = d;
  const student = demoPerson();

  await openClass(d);
  await openFromMenu(d, 'Roster');
  const add = page.getByRole('button', { name: 'Add student' });
  await add.waitFor();
  await d.say('Your roster lists every student in your class');
  await d.say('Tap Add student');
  await d.tap(add);

  const dialog = page.getByRole('dialog', { name: 'Add student' });
  await dialog.waitFor();
  await d.say('Type the student’s full name');
  await d.type(dialog.getByLabel(/^Full name/), student.fullName);
  await d.say('Choose their gender');
  await d.choose(dialog.getByLabel(/^Gender/), student.gender);
  await d.say('Add their birthday');
  await d.type(dialog.getByLabel(/^Day of birth/), '14');
  await d.choose(dialog.getByLabel(/^Month of birth/), 'March');

  // Children's and teenagers' classes ask for more, so the flow follows whichever form it is given.
  const isMinor = await dialog.getByLabel(/^Guardian name/).isVisible();
  if (isMinor) {
    await d.say('Children and teenagers need their year of birth too');
    await d.type(dialog.getByLabel(/^Year of birth/), '2014');
  }

  await d.say('Phone and email are optional');
  await d.type(dialog.getByLabel(/^Phone/), demoPhone());
  await d.say('Then their address');
  await d.type(dialog.getByLabel(/^Address/), '14 Oyemekun Road, Akure');

  if (isMinor) {
    await d.say('And their parent or guardian');
    await d.type(dialog.getByLabel(/^Guardian name/), `Mrs ${student.surname}`);
  } else {
    await d.say('And what they do for a living');
    await d.type(dialog.getByLabel(/^Occupation/), 'Trader');
  }

  await d.say('Tap Create and enrol');
  await d.tap(dialog.getByRole('button', { name: 'Create and enrol' }));
  await page.getByRole('status').filter({ hasText: 'enrolled as' }).waitFor();
  await d.say('Done. They get a student code and join your roster');
}

async function markStudent(d, row, { attendance, participation, classwork, notes }) {
  const { page } = d;
  await d.tap(row);
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();

  await d.say(notes.attendance);
  await d.tap(dialog.getByRole('radio', { name: attendance }));

  if (participation !== undefined) {
    await d.say(notes.participation);
    await d.type(dialog.getByRole('spinbutton', { name: /^Participation/ }), participation);
  }
  if (classwork !== undefined) {
    await d.say(notes.classwork);
    await d.type(dialog.getByRole('spinbutton', { name: /^Classwork/ }), classwork);
    const increase = dialog.getByRole('button', { name: /^Increase Classwork/ });
    if (await increase.isEnabled()) await d.tap(increase);
  }

  await d.say(notes.done ?? 'Tap Done');
  await d.tap(dialog.getByRole('button', { name: 'Done' }));
  await dialog.waitFor({ state: 'hidden' });
}

async function markRegister(d) {
  const { page } = d;

  await openClass(d);
  await openFromMenu(d, 'Register');
  const rows = page
    .getByRole('button', { name: /, (not marked|Present|Late|Absent)$/ })
    .filter({ hasNotText: 'Visitor ·' });
  await rows.first().waitFor();
  if ((await rows.count()) < 3) {
    throw new Error('The demo class needs at least three students on its register.');
  }

  await d.say('The register opens on this Sunday');
  await d.say('Tap a student’s name to mark them');
  await markStudent(d, rows.nth(0), {
    attendance: 'Present',
    participation: '16',
    classwork: '11',
    notes: {
      attendance: 'Choose Present, Late or Absent',
      participation: 'Type their participation mark, out of 20',
      classwork: 'Then classwork, out of 15. The + and − buttons work too',
      done: 'Tap Done. It saves by itself',
    },
  });

  await d.say('Next student');
  await markStudent(d, rows.nth(1), {
    attendance: 'Late',
    participation: '12',
    notes: {
      attendance: 'Late students can still earn marks',
      participation: 'Type their participation mark',
    },
  });

  await d.say('And the next');
  await markStudent(d, rows.nth(2), {
    attendance: 'Absent',
    notes: { attendance: 'An absent student scores nothing for that Sunday' },
  });

  const remaining = page.getByRole('button', { name: 'Mark remaining present' });
  if (await remaining.isEnabled()) {
    await d.scrollTo(remaining);
    await d.say('Everyone else was present? Tap Mark remaining present');
    await d.tap(remaining);
  }
  await d.say('All saved. Marking closes at 10:15am on Sunday');
}

async function addVisitor(d) {
  const { page } = d;
  const visitor = demoPerson();

  await openClass(d);
  await openFromMenu(d, 'Register');
  const add = page.getByRole('button', { name: 'Add visitor', exact: true });
  await add.waitFor();
  await d.say('A guest in your class? Scroll down to Add visitor');
  await d.scrollTo(add);
  await d.tap(add);

  const dialog = page.getByRole('dialog', { name: 'Add visitor' });
  await dialog.waitFor();
  await d.say('Only their name is required');
  await d.type(dialog.getByLabel(/^Full name/), visitor.fullName);
  await d.say('Add a phone number if they give one');
  await d.type(dialog.getByLabel(/^Phone/), demoPhone());
  await d.say('Fill in anything else you know');
  await d.choose(dialog.getByLabel(/^Gender/), visitor.gender);
  await d.choose(dialog.getByLabel(/^How they heard/), 'Invited by a member');
  await d.type(dialog.getByLabel(/^Invited by/), 'Sister Bukola');

  await d.say('Tap Save visitor');
  await d.tap(dialog.getByRole('button', { name: 'Save visitor' }));

  // A phone already on record is questioned once, and a second press confirms it. Random numbers
  // make that rare, but a collision should not end the recording.
  const saved = page.getByRole('status').filter({ hasText: 'Visitor recorded' });
  const confirm = dialog.getByRole('button', { name: 'Add anyway' });
  await saved.or(confirm).first().waitFor();
  if (await confirm.isVisible()) await d.tap(confirm);
  await saved.waitFor();

  await d.say('They are now on the register. Mark them like any student');
  const row = page.getByRole('button', { name: new RegExp(`^${escapeRegExp(visitor.fullName)}, `) });
  await d.scrollTo(row);
  await markStudent(d, row, {
    attendance: 'Present',
    notes: { attendance: 'Choose Present, Late or Absent' },
  });
  await d.say('After three Sundays, a visitor can be enrolled as a student');
}

const FLOWS = [
  { slug: 'sign-in', title: 'Signing in', signedIn: false, run: signIn },
  { slug: 'add-student', title: 'Adding a student', signedIn: true, run: addStudent },
  { slug: 'mark-register', title: 'Marking the register', signedIn: true, run: markRegister },
  { slug: 'add-visitor', title: 'Adding a visitor', signedIn: true, run: addVisitor },
];

/**
 * Signs the demo teacher in once, off camera, and opens each screen so the dev server compiles it
 * now rather than during a take. The recorded flows start from the session this returns.
 */
async function signedInState(browser) {
  const context = await browser.newContext(PHONE);
  try {
    const page = await context.newPage();
    await page.goto(`${BASE_URL}/login`, { timeout: 120_000 });

    const response = await context.request.post(`${BASE_URL}/api/auth/sign-in`, {
      data: { phone: DEMO_PHONE, password: DEMO_PASSWORD },
    });
    if (!response.ok()) {
      throw new Error(`The demo teacher could not sign in: ${await response.text()}`);
    }

    for (const path of ['/class', '/class/students', '/class/register', '/me/account']) {
      await page.goto(`${BASE_URL}${path}`, { timeout: 120_000 });
      const landed = new URL(page.url()).pathname;
      if (landed !== path) {
        throw new Error(`${path} sent the demo account to ${landed}. Is it assigned to a class?`);
      }
    }

    return await context.storageState();
  } finally {
    await context.close();
  }
}

function encode(dir, frames, endAt, captions, output) {
  if (frames.length === 0) throw new Error('Chrome sent no frames to encode.');

  const lines = ['ffconcat version 1.0'];
  frames.forEach((frame, index) => {
    const next = frames[index + 1]?.at ?? endAt;
    lines.push(`file '${frame.file}'`, `duration ${Math.max(next - frame.at, 0.001).toFixed(3)}`);
  });
  // The concat demuxer ignores the last entry's duration unless that file is listed once more.
  lines.push(`file '${frames.at(-1).file}'`);
  writeFileSync(join(dir, 'frames.txt'), lines.join('\n'));
  writeFileSync(join(dir, 'captions.ass'), captions.toAss(frames[0].at, endAt));

  // Run from the frames directory so the subtitles filter gets a bare file name: a Windows drive
  // colon inside a filter graph needs escaping that differs between FFmpeg builds.
  const filter = [
    'fps=30',
    `scale=${FRAME.screenWidth}:-2:flags=lanczos`,
    `pad=${FRAME.width}:${FRAME.height}:${(FRAME.width - FRAME.screenWidth) / 2}:${FRAME.top}:color=0x${BRAND.slice(1)}`,
    'subtitles=captions.ass',
    'format=yuv420p',
  ].join(',');

  const result = spawnSync(
    'ffmpeg',
    [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      'frames.txt',
      '-vf',
      filter,
      '-c:v',
      'libx264',
      '-preset',
      'slow',
      '-crf',
      '18',
      '-movflags',
      '+faststart',
      '-an',
      output,
    ],
    { cwd: dir, encoding: 'utf8' },
  );
  if (result.status !== 0) {
    throw new Error(`FFmpeg failed: ${result.stderr || result.error?.message}`);
  }
}

async function record(browser, flow, storageState) {
  const name = `${String(FLOWS.indexOf(flow) + 1).padStart(2, '0')}-${flow.slug}`;
  const workDir = join(OUT_DIR, 'work', name);
  const output = join(OUT_DIR, `${name}.mp4`);
  rmSync(workDir, { recursive: true, force: true });
  mkdirSync(workDir, { recursive: true });

  const context = await browser.newContext({
    ...PHONE,
    ...(flow.signedIn ? { storageState } : {}),
  });
  await context.addInitScript(installOverlay, HIDDEN_TEXT);
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);

  const captions = new Captions();
  const capture = await startCapture(page, workDir);
  let endAt;

  try {
    await titleCard(page, flow.title);
    await flow.run(director(page, captions));
    await page.waitForTimeout(HOLD_MS);
  } catch (error) {
    await page.screenshot({ path: join(OUT_DIR, `${name}-failed.png`) }).catch(() => {});
    throw error;
  } finally {
    endAt = await capture.stop();
    await context.close();
  }

  encode(workDir, capture.frames, endAt, captions, output);
  rmSync(workDir, { recursive: true, force: true });
  return output;
}

async function main() {
  const args = process.argv.slice(2);
  const wanted = args.filter((arg) => !arg.startsWith('--'));
  const unknown = wanted.filter((slug) => !FLOWS.some((flow) => flow.slug === slug));
  if (unknown.length > 0) {
    const slugs = FLOWS.map((flow) => flow.slug).join(', ');
    console.error(`Unknown flow: ${unknown.join(', ')}. Choose from ${slugs}.`);
    process.exit(1);
  }
  const flows = wanted.length === 0 ? FLOWS : FLOWS.filter((flow) => wanted.includes(flow.slug));

  const problems = [];
  if (env.NEXT_PUBLIC_ENVIRONMENT === 'production') {
    problems.push('This is a production environment. Record against staging with a demo class.');
  }
  if (DEMO_PHONE === undefined || DEMO_PASSWORD === undefined) {
    problems.push('Set DEMO_PHONE and DEMO_PASSWORD in .env.local to a demo teacher with a class.');
  }
  if (spawnSync('ffmpeg', ['-version']).status !== 0) {
    problems.push('FFmpeg is not on PATH. Install it (choco install ffmpeg) and open a new terminal.');
  }
  try {
    await fetch(`${BASE_URL}/login`);
  } catch {
    problems.push(`Nothing is answering at ${BASE_URL}. Start the app first with npm run dev.`);
  }
  if (problems.length > 0) {
    for (const problem of problems) console.error(`✗ ${problem}`);
    process.exit(1);
  }

  mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch({
    channel: env.TUTORIAL_BROWSER ?? 'chrome',
    headless: !args.includes('--headed'),
  });

  let failed = 0;
  try {
    const storageState = flows.some((flow) => flow.signedIn)
      ? await signedInState(browser)
      : undefined;

    for (const flow of flows) {
      process.stdout.write(`Recording ${flow.slug}… `);
      try {
        const output = await record(browser, flow, storageState);
        console.log(`✓ ${output}`);
      } catch (error) {
        failed += 1;
        console.log(`✗ ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  } finally {
    await browser.close();
  }

  if (failed > 0) {
    console.error(`\n${failed} flow(s) failed. A screenshot of where each stopped is in ${OUT_DIR}.`);
    process.exit(1);
  }
}

await main();
