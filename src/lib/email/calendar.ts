import type { DateOnly } from '@/lib/data/types';
import { PREP_CLASS_ENDS, PREP_CLASS_STARTS } from '@/lib/domain/prep';
import { SCHOOL_NAME } from '@/lib/config/church';

/**
 * A Thursday's class as a calendar entry, for the link email's "add to your calendar".
 *
 * Offered two ways, because the workforce's phones are. Most are Android, where Google Calendar is
 * already signed in and a link straight to its new-event page is one tap. An iPhone or Outlook reads
 * a standard `.ics` file instead, which the app serves (`/api/prep/calendar`) rather than attaching:
 * the link email goes out through Resend's batch endpoint, which does not carry attachments.
 */

const TITLE = `${SCHOOL_NAME} preparatory class`;

/** How long before the class the `.ics` entry's own reminder goes off. */
const REMINDER_MINUTES = 30;

/**
 * Start and end as moments in time. Lagos keeps UTC+1 all year, with no daylight saving, so the
 * offset is fixed rather than looked up.
 */
export function prepClassWindow(on: DateOnly): { start: Date; end: Date } {
  return {
    start: new Date(`${on}T${PREP_CLASS_STARTS}:00+01:00`),
    end: new Date(`${on}T${PREP_CLASS_ENDS}:00+01:00`),
  };
}

/** `20261203T170000Z`: the UTC form both Google's link and the `.ics` format take. */
function utcStamp(moment: Date): string {
  return moment.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function description(joinUrl: string): string {
  return `Join the class online from the SBS Portal: ${joinUrl}`;
}

/** Opens Google Calendar's new-event page with the class filled in. */
export function googleCalendarUrl(on: DateOnly, joinUrl: string): string {
  const { start, end } = prepClassWindow(on);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: TITLE,
    dates: `${utcStamp(start)}/${utcStamp(end)}`,
    details: description(joinUrl),
    location: joinUrl,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** Commas, semicolons and backslashes are separators in `.ics` text and have to be escaped. */
function icsText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,');
}

/**
 * The class as a single-event `.ics` file, with a reminder before it starts.
 *
 * The UID is the date alone, so adding the same Thursday twice updates one entry rather than making
 * two. Lines end in CRLF, as the format requires.
 */
export function prepClassIcs(on: DateOnly, joinUrl: string, now: Date = new Date()): string {
  const { start, end } = prepClassWindow(on);

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SBS Portal//Prep class//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:prep-${on}@sbs-portal`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART:${utcStamp(start)}`,
    `DTEND:${utcStamp(end)}`,
    `SUMMARY:${icsText(TITLE)}`,
    `DESCRIPTION:${icsText(description(joinUrl))}`,
    `URL:${joinUrl}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsText(TITLE)}`,
    `TRIGGER:-PT${REMINDER_MINUTES}M`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
