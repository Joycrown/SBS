import { serverEnv } from '@/lib/config/env';

/**
 * A cron route has no session to authenticate: the caller is a scheduler, not a person, so a shared
 * secret in `Authorization: Bearer …` is the whole gate.
 *
 * One check serves both platforms, because both send the same header. Vercel Cron calls the route's
 * URL directly and signs it with `CRON_SECRET` from the project's environment; Netlify schedules a
 * function rather than a URL, so the wrappers in `netlify/functions` read the same variable and send
 * it themselves. Nothing here needs to know which one called.
 *
 * Refuses when the secret is unset rather than defaulting open. An unconfigured deployment leaving a
 * route that emails the whole workforce publicly callable is the worse failure by far.
 */
export function isAuthorisedCron(request: Request): boolean {
  const secret = serverEnv().CRON_SECRET;
  if (secret === undefined || secret === '') return false;

  const header = request.headers.get('authorization');
  return header === `Bearer ${secret}`;
}

export function cronRefusal(): Response {
  return Response.json({ error: 'Not authorised.' }, { status: 401 });
}
