import type { CategoryCode } from '@/lib/data/types';

const CATEGORY_SEGMENT: Record<CategoryCode, string> = {
  adults: 'ADT',
  youths: 'YTH',
  teenagers: 'TEN',
  children: 'CHD',
};

const SEQUENCE_WIDTH = 4;

export function studentCode(category: CategoryCode, yearStart: number, sequence: number): string {
  const segment = CATEGORY_SEGMENT[category];
  const padded = String(sequence).padStart(SEQUENCE_WIDTH, '0');

  return `SBS-${yearStart}-${segment}-${padded}`;
}

export function categorySegment(category: CategoryCode): string {
  return CATEGORY_SEGMENT[category];
}
