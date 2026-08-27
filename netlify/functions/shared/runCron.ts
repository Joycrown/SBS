/**
 * Calls one of the app's cron routes with the shared secret.
 *
 * The scheduled functions are deliberately thin. Netlify schedules functions rather than URLs, but
 * the work belongs with the rest of the application code where it can import the repository and the
 * email templates — so these only carry the secret and report what happened.
 */
export async function runCron(job: string): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (secret === undefined || secret === '') {
    // Refused rather than attempted: the route would reject it anyway, and saying so here names the
    // missing variable instead of leaving an unexplained 401 in the logs.
    console.error(`${job}: CRON_SECRET is not set, so the job cannot authenticate.`);
    return new Response('CRON_SECRET is not set', { status: 500 });
  }

  // Netlify's own address for the running deployment, so a branch deploy calls itself rather than
  // reaching into production.
  const base = process.env.URL ?? process.env.DEPLOY_URL;
  if (base === undefined) {
    console.error(`${job}: no site URL in the environment.`);
    return new Response('No site URL', { status: 500 });
  }

  const response = await fetch(`${base}/api/cron/${job}`, {
    headers: { Authorization: `Bearer ${secret}` },
  });

  const body = await response.text();
  // Logged either way: a scheduled job nobody watches is only visible through what it leaves behind.
  console.log(`${job}: HTTP ${response.status} ${body.slice(0, 500)}`);

  return new Response(body, { status: response.status });
}
