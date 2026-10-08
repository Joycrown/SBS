/**
 * How the Sunday report words its figures, shared by the totals and the class table so the same
 * number never reads two different ways on one screen.
 */

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function studentBreakdown(late: number, absent: number, unmarked: number): string {
  const parts = [
    late > 0 ? `${late} late` : null,
    absent > 0 ? `${absent} absent` : null,
    unmarked > 0 ? `${unmarked} not marked` : null,
  ].filter((part) => part !== null);

  return parts.length === 0 ? 'Everyone came on time' : parts.join(' · ');
}

export function visitorDetail(visitors: number, firstVisits: number): string {
  if (visitors === 0) return 'None this Sunday';

  const returning = visitors - firstVisits;
  return [
    firstVisits > 0 ? `${firstVisits} new` : null,
    returning > 0 ? `${returning} returning` : null,
  ]
    .filter((part) => part !== null)
    .join(' · ');
}

export function workforceDetail(absent: number, unmarked: number): string {
  const parts = [
    absent > 0 ? `${absent} absent` : null,
    unmarked > 0 ? `${unmarked} not marked` : null,
  ].filter((part) => part !== null);

  return parts.length === 0 ? 'Everyone present' : parts.join(' · ');
}
