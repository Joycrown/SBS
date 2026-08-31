import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * Two jobs on every app request: refresh the session so a long Sunday morning does not expire
 * mid-register, and send a signed-out visitor to the login page rather than a broken shell.
 *
 * This is not the access boundary — RLS is. A forged cookie still reads nothing. This only decides
 * which page someone is shown.
 */

const PUBLIC_PATHS = ['/', '/login', '/claim', '/reset-password'];

/**
 * How much life an access token must have left to be taken at face value.
 *
 * Comfortably longer than a page load, so a token accepted here cannot expire while the queries the
 * page issues are still in flight; short enough that the refresh still happens well inside the
 * token's hour. Supabase's own client refreshes with a similar margin.
 */
const REFRESH_MARGIN_MS = 5 * 60 * 1000;

/**
 * The access token's expiry, read from the session cookie without a network call.
 *
 * `@supabase/ssr` stores the session as JSON under `sb-<ref>-auth-token`, splitting it across
 * `.0`, `.1`, … when it outgrows a single cookie, and may prefix the value with `base64-`. Only the
 * `expires_at` claim is wanted, and no signature is checked: a forged cookie gets a page rendered
 * rather than data, because every query behind it still goes through RLS. Anything unparseable
 * returns null, which falls through to asking Supabase properly.
 */
function accessTokenExpiry(request: NextRequest): number | null {
  const parts: Array<{ name: string; value: string }> = [];

  for (const cookie of request.cookies.getAll()) {
    if (/^sb-.+-auth-token(\.\d+)?$/.test(cookie.name)) parts.push(cookie);
  }
  if (parts.length === 0) return null;

  // Chunk order is the cookie name's numeric suffix, which the header order does not guarantee.
  parts.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));

  let raw = parts.map((part) => part.value).join('');
  if (raw.startsWith('base64-')) {
    try {
      raw = atob(raw.slice('base64-'.length));
    } catch {
      return null;
    }
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;

    const expiresAt = (parsed as { expires_at?: unknown }).expires_at;
    // Seconds in the token, milliseconds everywhere else here.
    return typeof expiresAt === 'number' ? expiresAt * 1000 : null;
  } catch {
    return null;
  }
}

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url === undefined || key === undefined) return response;

  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((entry) => path === entry || path.startsWith(`${entry}/`));

  /*
   * Whether this request needs Supabase asked about the session at all.
   *
   * `getUser` is a network call to Supabase's auth server, and this middleware runs before *every*
   * page is served — so it used to add a full round trip to the front of every navigation, on the
   * critical path, before Next had even started rendering. On mobile data that alone was most of a
   * second per page.
   *
   * It is only needed for two things: deciding whether to redirect a signed-out visitor, and
   * refreshing a token that is close to expiring. A public path needs neither, and a request
   * carrying a token with plenty of life left needs only the second — which is why the expiry is
   * read from the cookie first and Supabase is consulted only when it is worth the trip.
   *
   * This is not the access boundary and never was: RLS is. Reading the expiry without verifying the
   * signature decides which page someone is shown, not what they can read, and a forged cookie
   * still returns nothing from every query.
   */
  const expiry = accessTokenExpiry(request);

  // A token with plenty of life left answers both questions on its own: someone is signed in, and
  // there is nothing to refresh yet. This is the common case — every navigation within a session —
  // and it now costs no network at all.
  if (expiry !== null && expiry - Date.now() > REFRESH_MARGIN_MS) return response;

  // No readable token on a public path: nobody to redirect and nothing to refresh.
  if (expiry === null && isPublic) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (entries) => {
        for (const entry of entries) response.cookies.set(entry.name, entry.value, entry.options);
      },
    },
  });

  // getUser, not getSession: this validates the token with Supabase instead of trusting the cookie,
  // and refreshes it when it has expired. Any rotated cookies land on `response` via setAll above.
  const { data } = await supabase.auth.getUser();

  if (data.user === null && !isPublic) {
    const login = request.nextUrl.clone();
    login.pathname = '/login';
    // Carry the destination so signing in returns to where they were headed.
    login.search = path === '/' ? '' : `?next=${encodeURIComponent(path)}`;

    const redirect = NextResponse.redirect(login);
    // Carry over whatever the refresh attempt wrote. A redirect is a fresh response, so without
    // this the rotated cookies are dropped and the next request refreshes from a token that has
    // already been used — which invalidates the session and logs the person out for good.
    for (const cookie of response.cookies.getAll()) {
      redirect.cookies.set(cookie);
    }
    return redirect;
  }

  return response;
}

export const config = {
  /**
   * Skips API routes, Next's own assets, and anything that looks like a file.
   *
   * The trailing `\\.` clause is what matters: a request with an extension is an asset, and
   * redirecting one to the login page serves HTML where an image was expected, which shows up as a
   * broken image rather than as an auth problem. API routes authenticate themselves and must answer
   * with a status rather than a redirect.
   */
  matcher: ['/((?!api/|_next/|.*\\.[a-zA-Z0-9]+$).*)'],
};
