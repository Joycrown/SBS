import { prepClassIcs } from '@/lib/email/calendar';
import { prepJoinUrl } from '@/lib/email/config';

/**
 * One Thursday's prep class as an `.ics` file, for the link email's "iPhone or Outlook" calendar
 * link. Tapping it on an iPhone offers to add the class to Calendar; elsewhere the file opens in
 * whatever calendar the phone or computer uses.
 *
 * Public, deliberately: it holds a date, the class times and the room's address, all of which the
 * email already carries, and the room itself checks who may join. Requiring a sign-in would make the
 * link fail for exactly the people tapping it from their inbox.
 */
export function GET(request: Request): Response {
  const date = new URL(request.url).searchParams.get('date') ?? '';

  // A real calendar date, so nothing but a date is ever written into the file.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
    return new Response('That date could not be read.', { status: 400 });
  }

  return new Response(prepClassIcs(date, prepJoinUrl()), {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="sbs-prep-${date}.ics"`,
      // The same date always gives the same file, bar its timestamp.
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
