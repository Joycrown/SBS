import { serverEnv } from '@/lib/config/env';

/**
 * A cron route has no session to authenticate: the caller is a scheduler, not a person. The
 * scheduled functions in `netlify/functions` send `Authorization: Bearer $CRON_SECRET`, so that
 * shared secret is the whole gate.
 *
 * Refuses when the secret is unset rather than defaulting open. An unconfigured deployment leaving
 * a route that emails the whole workforce publicly callable is the worse failure by far.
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
