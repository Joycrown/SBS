import { beforeAll, describe, expect, it } from 'vitest';
import { absenceLetter } from './pastoral';
import { invitationEmail } from './transactional';

beforeAll(() => {
  // Composing a template must not need send credentials, only somewhere for its links to point.
  process.env.APP_URL = 'https://sbs.example.com';
});

describe('one letterform, many letters', () => {
  it('signs a pastoral letter and gives it no button', () => {
    const message = absenceLetter({ to: 'a@example.com', firstName: 'Adebayo', stage: 2 });

    expect(message.html).toContain('Pastor D.B. Ilori');
    expect(message.html).toContain('Resident Pastor');
    expect(message.html).not.toContain('Claim your account');
  });

  it('gives transactional mail a button and no signature', () => {
    const message = invite();

    expect(message.html).toContain('Claim your account');
    expect(message.html).toContain('Workforce invitation');
    expect(message.html).not.toContain('Pastor D.B. Ilori');
  });

  it('renders every absence stage with its own words', () => {
    const subjects = ([1, 2, 3, 4, 5] as const).map(
      (stage) => absenceLetter({ to: 'a@example.com', firstName: 'Adebayo', stage }).subject,
    );

    expect(new Set(subjects).size).toBe(subjects.length);
  });

  it('addresses the reader by name', () => {
    const message = absenceLetter({ to: 'a@example.com', firstName: 'Adebayo', stage: 1 });

    expect(message.html).toContain('Dear Adebayo,');
    expect(message.text).toContain('Dear Adebayo,');
  });
});

describe('plain-text half', () => {
  it('never leaks markup a plain reader would see raw', () => {
    const message = invite();

    expect(message.text).not.toMatch(/<[^>]+>/);
    expect(message.text).toContain('08030000002');
  });

  it('carries the link, since a text reader cannot click a button', () => {
    expect(invite().text).toContain('https://sbs.example.com/claim');
  });
});

describe('preheader', () => {
  it('skips the salutation, which makes a poor inbox preview', () => {
    const message = absenceLetter({ to: 'a@example.com', firstName: 'Adebayo', stage: 2 });
    const preview = message.html.split('opacity:0">')[1]?.split('<')[0] ?? '';

    expect(preview).toBe('Two Sundays have passed now without you, and you have been on my mind.');
  });
});

function invite() {
  return invitationEmail({
    to: 'a@example.com',
    fullName: 'Grace Adeyemi',
    phone: '08030000002',
    expiryDays: 14,
  });
}
