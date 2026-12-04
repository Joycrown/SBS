import type { Config } from '@netlify/functions';
import { runCron } from './shared/runCron.js';

/** Thursday 16:00 Lagos (15:00 UTC): the join link for that evening's preparatory class. */
export default async function handler(): Promise<Response> {
  return runCron('prep-links');
}

export const config: Config = { schedule: '0 15 * * 4' };
