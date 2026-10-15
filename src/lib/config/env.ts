import { z } from 'zod';

/**
 * Every external service is declared here and validated once. A missing or malformed variable
 * throws at first use with the name of the offender, rather than surfacing as a confusing failure
 * while a class is recording its register.
 */

const publicSchema = z.object({
  NEXT_PUBLIC_ENVIRONMENT: z.enum(['local', 'staging', 'production']).default('local'),
  // Required, not optional: every screen reads through Supabase, so a missing value is not a
  // degraded feature but a broken app, and it should fail at boot rather than on a Sunday.
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  NEXT_PUBLIC_LIVEKIT_URL: z.string().optional(),
  /**
   * `true` lets the class workforce mark any Sunday at any time, for testing on local and staging.
   *
   * Ignored in production — see `isOpenMarking`. The database needs its matching switch set too
   * (scripts/open-marking.mjs), or the screens offer marks the database then refuses.
   *
   * Blank is allowed and means off, so an emptied variable on a host does not stop the app booting.
   */
  NEXT_PUBLIC_OPEN_MARKING: z.enum(['true', 'false', '']).optional(),
});

const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20).optional(),
  DATABASE_URL: z.string().optional(),
  LIVEKIT_API_KEY: z.string().optional(),
  LIVEKIT_API_SECRET: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  EMAIL_REPLY_TO: z.string().optional(),
  /**
   * Outside production, redirects every message to this address instead of dropping the ones that
   * are not allowlisted. Ignored in production, where mail must reach the person it names.
   */
  DEV_EMAIL_OVERRIDE: z.string().optional(),
  /**
   * `true` lets a staging deployment email anyone, not only the allowlisted test domains, so testers
   * receive their own invitations and resets. Opt-in because staging's scheduled jobs then reach
   * every real address in its data too. DEV_EMAIL_OVERRIDE still wins when both are set. Ignored in
   * production, which always delivers.
   */
  EMAIL_DELIVER_ALL: z.enum(['true', 'false', '']).optional(),
  APP_URL: z.string().url().optional(),
  CRON_SECRET: z.string().optional(),
});

export type PublicEnv = z.infer<typeof publicSchema>;
export type ServerEnv = z.infer<typeof serverSchema>;

function fail(issues: z.ZodIssue[]): never {
  const detail = issues
    .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');

  throw new Error(`Environment is not configured correctly:\n${detail}`);
}

let publicCache: PublicEnv | null = null;

export function publicEnv(): PublicEnv {
  if (publicCache !== null) return publicCache;

  // Referenced individually because Next inlines NEXT_PUBLIC_* at build time.
  const parsed = publicSchema.safeParse({
    NEXT_PUBLIC_ENVIRONMENT: process.env.NEXT_PUBLIC_ENVIRONMENT,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_LIVEKIT_URL: process.env.NEXT_PUBLIC_LIVEKIT_URL,
    NEXT_PUBLIC_OPEN_MARKING: process.env.NEXT_PUBLIC_OPEN_MARKING,
  });

  if (!parsed.success) fail(parsed.error.issues);

  publicCache = parsed.data;
  return publicCache;
}

let serverCache: ServerEnv | null = null;

export function serverEnv(): ServerEnv {
  if (serverCache !== null) return serverCache;

  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) fail(parsed.error.issues);

  serverCache = parsed.data;
  return serverCache;
}

/** Throws naming the feature and the variable, so the fix is obvious from the message. */
export function required<T>(feature: string, name: string, value: T | undefined): T {
  if (value === undefined || value === '') {
    throw new Error(`${feature} needs ${name}. Set it in the environment for this deployment.`);
  }
  return value;
}

export interface FeatureAvailability {
  liveKit: boolean;
  email: boolean;
}

/**
 * Lets a screen degrade honestly instead of failing when an optional service is not configured.
 * Supabase is not listed: the app cannot run without it, so its absence is a boot failure.
 */
export function features(): FeatureAvailability {
  const pub = publicEnv();
  const server = serverEnv();

  return {
    liveKit:
      pub.NEXT_PUBLIC_LIVEKIT_URL !== undefined &&
      server.LIVEKIT_API_KEY !== undefined &&
      server.LIVEKIT_API_SECRET !== undefined,
    email: server.RESEND_API_KEY !== undefined && server.EMAIL_FROM !== undefined,
  };
}

export function isProduction(): boolean {
  return publicEnv().NEXT_PUBLIC_ENVIRONMENT === 'production';
}
