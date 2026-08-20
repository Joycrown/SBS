export interface ParsedCsv {
  headers: string[];
  rows: string[][];
}

/**
 * RFC 4180 style parser: handles quoted fields containing commas, newlines and escaped quotes,
 * strips a UTF-8 byte order mark, and tolerates both CRLF and LF line endings.
 */
export function parseCsv(input: string): ParsedCsv {
  const text = input.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let index = 0;

  function endField(): void {
    row.push(field);
    field = '';
  }

  function endRow(): void {
    endField();
    // Skip rows that are entirely empty, which trailing newlines produce.
    if (row.some((value) => value.trim() !== '')) rows.push(row);
    row = [];
  }

  while (index < text.length) {
    const char = text[index];

    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 2;
          continue;
        }
        inQuotes = false;
        index += 1;
        continue;
      }
      field += char;
      index += 1;
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      index += 1;
      continue;
    }

    if (char === ',') {
      endField();
      index += 1;
      continue;
    }

    if (char === '\r') {
      index += 1;
      continue;
    }

    if (char === '\n') {
      endRow();
      index += 1;
      continue;
    }

    field += char;
    index += 1;
  }

  if (field !== '' || row.length > 0) endRow();

  const [headers = [], ...body] = rows;
  return { headers: headers.map((header) => header.trim()), rows: body };
}

export function normaliseHeader(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}
