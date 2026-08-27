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

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url === undefined || key === undefined) return response;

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

  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((entry) => path === entry || path.startsWith(`${entry}/`));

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
