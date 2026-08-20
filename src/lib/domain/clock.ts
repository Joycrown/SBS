import type { DateOnly } from '@/lib/data/types';

/**
 * Fixed "today" while the app runs on mock data, so the register's edit window and the greyed
 * Sundays behave predictably in review.
 */
// TODO: replace with the real Africa/Lagos date once the backend lands in SBS-80.
export const TODAY: DateOnly = '2026-09-13';
