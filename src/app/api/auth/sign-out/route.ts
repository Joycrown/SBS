import { cookies } from 'next/headers';
import { serverClient } from '@/lib/supabase/clients';

/**
 * Clears the session cookie server-side. Removing it in the browser alone would leave the refresh
 * token valid, so signing out has to go through Supabase.
 */
export async function POST(): Promise<Response> {
  const store = await cookies();
  const supabase = serverClient({
    getAll: () => store.getAll(),
    set: (name, value, options) => store.set({ name, value, ...options }),
  });

  await supabase.auth.signOut();
  return Response.json({ ok: true });
}
