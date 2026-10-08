import type { Config } from '@netlify/functions';
import { runCron } from './shared/runCron.js';

/** Tuesday and Friday evenings: letters to the workforce about Sunday and Thursday respectively. */
export default async function handler(): Promise<Response> {
  return runCron('workforce-letters');
}

export const config: Config = { schedule: '0 19 * * 2,5' };
