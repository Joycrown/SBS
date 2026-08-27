import type { Config } from '@netlify/functions';
import { runCron } from './shared/runCron.js';

/** Tuesday evening: the Pastor's letters, two days after Sunday so registers are in. */
export default async function handler(): Promise<Response> {
  return runCron('absence-letters');
}

export const config: Config = { schedule: '0 19 * * 2' };
