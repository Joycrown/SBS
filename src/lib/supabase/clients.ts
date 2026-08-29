import { createBrowserClient, createServerClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * The public Supabase credentials, referenced literally.
 *
 * Next substitutes `NEXT_PUBLIC_*` at build time only where it can see the exact expression in the
 * source. A dynamic lookup like `process.env[name]` compiles to nothing in a browser bundle, so it
 * reads as unset there while working fine on the server.
 */
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

function required(name: string, value: string | undefined): string {
  if (value === undefined || value === '') {
    throw new Error(`${name} is not set. Copy .env.example to .env.local and fill it in.`);
  }
  return value;
}

function publicCredentials(): { url: string; anonKey: string } {
  return {
    url: required('NEXT_PUBLIC_SUPABASE_URL', SUPABASE_URL),
    anonKey: required('NEXT_PUBLIC_SUPABASE_ANON_KEY', SUPABASE_ANON_KEY),
  };
}

/**
 * The browser's client. One instance per document, so every caller shares the same session.
 *
 * Refresh is stated rather than left to defaults: the access token lasts an hour, and a Sunday
 * register or a 200-minute prep session outlives that. Without rotation a worker would be signed
 * out mid-register, and `@supabase/ssr` writes the rotated token to the cookie the server reads,
 * so both sides stay in step.
 */
export function browserClient(): SupabaseClient {
  const { url, anonKey } = publicCredentials();

  return createBrowserClient(url, anonKey, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      /*
       * Off, deliberately.
       *
       * `@supabase/ssr` forces `flowType: "pkce"` after spreading these options, so it cannot be
       * turned off. A PKCE client looks for `?code=` in the query and ignores fragment tokens — but
       * a recovery link from `generateLink` is implicit-flow, carrying `access_token` in the
       * fragment. Leaving detection on gave the SDK an initialization pass that raced the reset
       * screen for the same fragment and could clear it before it was read, which is how a valid
       * link ended up looking expired.
       *
       * SetPasswordForm reads the fragment and calls setSession itself, so nothing is lost.
       */
      detectSessionInUrl: false,
    },
  });
}

export interface CookieStore {
  getAll: () => Array<{ name: string; value: string }>;
  set: (name: string, value: string, options?: Record<string, unknown>) => void;
}

/** Anon-key client for a request: every query still passes through RLS. */
export function serverClient(cookies: CookieStore): SupabaseClient {
  const { url, anonKey } = publicCredentials();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll: () => cookies.getAll(),
      setAll: (entries) => {
        for (const entry of entries) cookies.set(entry.name, entry.value, entry.options);
      },
    },
  });
}

/**
 * Bypasses RLS. Only for the narrow server-side jobs that legitimately need it: resolving a phone
 * number to an account at sign-in, claiming an invitation, and recording prep presence from a
 * webhook. Never expose to the browser.
 *
 * The service role key is read inside the function rather than at module scope, so importing this
 * file from a client component cannot pull the key into the bundle.
 */
export function serviceClient(): SupabaseClient {
  const { url } = publicCredentials();
  const serviceKey = required('SUPABASE_SERVICE_ROLE_KEY', process.env.SUPABASE_SERVICE_ROLE_KEY);

  return createServerClient(url, serviceKey, {
    cookies: { getAll: () => [], setAll: () => undefined },
  });
}
