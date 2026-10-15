import { describe, expect, it } from 'vitest';
import { validateWorkerCsv, workerCsvTemplate } from './workerImport';

const HEADER = 'full_name,phone,email,gender,always_remote';

function file(...rows: string[]): string {
  return [HEADER, ...rows].join('\n');
}

const WORKER = 'Grace Adeyemi,08030000002,grace@example.com,female,no';

describe('required columns', () => {
  it('accepts a file with name, phone and email', () => {
    const report = validateWorkerCsv(file(WORKER));

    expect(report.missingColumns).toEqual([]);
    expect(report.errors).toEqual([]);
    expect(report.valid).toHaveLength(1);
  });

  it('reports missing required columns', () => {
    const report = validateWorkerCsv('full_name\nGrace');

    expect(report.missingColumns).toEqual(['phone', 'email']);
    expect(report.valid).toEqual([]);
  });
});

describe('phone and email are mandatory', () => {
  it('rejects a blank phone', () => {
    const report = validateWorkerCsv(file('Grace,,grace@example.com,,'));

    expect(report.errors[0]).toMatchObject({ column: 'phone' });
    expect(report.errors[0]?.message).toContain('required');
  });

  it('rejects a blank email', () => {
    const report = validateWorkerCsv(file('Grace,08030000002,,,'));

    expect(report.errors[0]).toMatchObject({ column: 'email' });
  });

  it('rejects a malformed phone', () => {
    const report = validateWorkerCsv(file('Grace,0123,grace@example.com,,'));

    expect(report.errors[0]?.message).toContain('not a valid Nigerian phone');
  });

  it('rejects a malformed email', () => {
    const report = validateWorkerCsv(file('Grace,08030000002,notanemail,,'));

    expect(report.errors[0]?.column).toBe('email');
  });
});

describe('duplicate phones are errors, not warnings', () => {
  it('rejects a phone repeated within the file', () => {
    const report = validateWorkerCsv(
      file(WORKER, 'Another Person,08030000002,other@example.com,male,'),
    );

    expect(report.errors[0]).toMatchObject({ lineNumber: 3, column: 'phone' });
    expect(report.errors[0]?.message).toContain('repeats row 2');
    expect(report.valid).toEqual([]);
  });

  it('rejects a phone already used by a worker', () => {
    const report = validateWorkerCsv(file(WORKER), ['08030000002']);

    expect(report.errors[0]?.message).toContain('already uses this phone');
  });

  it('matches an existing phone regardless of formatting', () => {
    const report = validateWorkerCsv(file(WORKER), ['+234 803 000 0002']);

    expect(report.errors).toHaveLength(1);
  });

  it('rejects a repeated email', () => {
    const report = validateWorkerCsv(
      file(WORKER, 'Other Person,08030000009,GRACE@example.com,male,'),
    );

    expect(report.errors[0]?.column).toBe('email');
  });
});

describe('optional fields', () => {
  it('accepts a blank gender', () => {
    expect(validateWorkerCsv(file('Grace,08030000002,g@example.com,,')).valid[0]?.gender).toBeNull();
  });

  it('rejects an unknown gender', () => {
    const report = validateWorkerCsv(file('Grace,08030000002,g@example.com,other,'));

    expect(report.errors[0]?.column).toBe('gender');
  });

  it('reads the always-remote flag from several truthy spellings', () => {
    const report = validateWorkerCsv(
      file(
        'A Worker,08030000002,a@example.com,,yes',
        'B Worker,08030000003,b@example.com,,TRUE',
        'C Worker,08030000004,c@example.com,,1',
        'D Worker,08030000005,d@example.com,,no',
      ),
    );

    expect(report.valid.map((row) => row.isAlwaysRemote)).toEqual([true, true, true, false]);
  });

  it('reads the admin column, defaulting to no', () => {
    const report = validateWorkerCsv(
      [
        'full_name,phone,email,admin',
        'A Worker,08030000002,a@example.com,yes',
        'B Worker,08030000003,b@example.com,No',
        'C Worker,08030000004,c@example.com,',
      ].join('\n'),
    );

    expect(report.errors).toEqual([]);
    expect(report.valid.map((row) => row.isAdmin)).toEqual([true, false, false]);
  });

  it('treats a file without the admin column as nobody being an admin', () => {
    const report = validateWorkerCsv(file(WORKER));

    expect(report.valid[0]?.isAdmin).toBe(false);
  });

  it('rejects an admin value it cannot read, rather than guessing', () => {
    const report = validateWorkerCsv(
      ['full_name,phone,email,admin', 'A Worker,08030000002,a@example.com,admn'].join('\n'),
    );

    expect(report.valid).toEqual([]);
    expect(report.errors[0]?.column).toBe('admin');
  });

  it('normalises an international phone to local form', () => {
    const report = validateWorkerCsv(file('Grace,+2348030000002,g@example.com,,'));

    expect(report.valid[0]?.phone).toBe('08030000002');
  });
});

describe('reporting', () => {
  it('counts the header as row one', () => {
    const report = validateWorkerCsv(file(WORKER, ',08030000009,x@example.com,,'));

    expect(report.errors[0]?.lineNumber).toBe(3);
  });

  it('reports every bad row rather than stopping at the first', () => {
    const report = validateWorkerCsv(
      file(',08030000009,a@example.com,,', 'B Worker,0123,b@example.com,,'),
    );

    expect(report.errors).toHaveLength(2);
  });

  it('ignores trailing blank lines', () => {
    const report = validateWorkerCsv(`${file(WORKER)}\n\n\n`);

    expect(report.totalRows).toBe(1);
  });
});

describe('workerCsvTemplate', () => {
  it('produces a file that validates cleanly', () => {
    const report = validateWorkerCsv(workerCsvTemplate());

    expect(report.errors).toEqual([]);
    expect(report.valid).toHaveLength(2);
    expect(report.valid[1]?.isAlwaysRemote).toBe(true);
    // An example imported by mistake must not hand out a permission.
    expect(report.valid.every((row) => !row.isAdmin)).toBe(true);
  });
});
