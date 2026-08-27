/** Quotes a field only when it needs it, escaping embedded quotes per RFC 4180. */
function quote(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function toCsv(
  headers: readonly string[],
  rows: ReadonlyArray<readonly string[]>,
): string {
  return [headers, ...rows].map((row) => row.map(quote).join(',')).join('\n');
}

export function downloadCsv(content: string, filename: string): void {
  // A byte order mark stops Excel mangling names with diacritics.
  const blob = new Blob([`﻿${content}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');

  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
