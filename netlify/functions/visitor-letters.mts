import type { Config } from '@netlify/functions';
import { runCron } from './shared/runCron.js';

/** Sunday evening: the Pastor's letters to visitors, after the day's registers have closed. */
export default async function handler(): Promise<Response> {
  return runCron('visitor-letters');
}

export const config: Config = { schedule: '0 16 * * 0' };
