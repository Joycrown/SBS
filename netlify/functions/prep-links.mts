import type { Config } from '@netlify/functions';
import { runCron } from './shared/runCron.js';

/** Wednesday morning: the join link for tomorrow's preparatory class. */
export default async function handler(): Promise<Response> {
  return runCron('prep-links');
}

export const config: Config = { schedule: '0 8 * * 3' };
