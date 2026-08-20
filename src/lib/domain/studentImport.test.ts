import { describe, expect, it } from 'vitest';
import { csvTemplate, validateStudentCsv, type ExistingStudent } from './studentImport';

const HEADER =
  'full_name,gender,category,class,dob_day,dob_month,dob_year,phone,email,address,occupation,guardian_name,guardian_phone';

function file(...rows: string[]): string {
  return [HEADER, ...rows].join('\n');
}

const ADULT = 'Adebayo Okafor,male,Adults,Adults A,14,3,,08030001111,a@example.com,Ibadan,Trader,,';
const CHILD = 'Chiamaka Eze,female,Children,Children A,2,9,2016,,,Ibadan,,Ngozi Eze,08030002222';

describe('required columns', () => {
  it('accepts a file with every required column', () => {
    const report = validateStudentCsv(file(ADULT));

    expect(report.missingColumns).toEqual([]);
    expect(report.valid).toHaveLength(1);
    expect(report.errors).toEqual([]);
  });

  it('reports a missing required column and validates nothing else', () => {
    const report = validateStudentCsv('full_name,gender\nAde,male');

    expect(report.missingColumns).toEqual(['category', 'class']);
    expect(report.valid).toEqual([]);
  });
});

describe('row validation', () => {
  it('rejects a row with no name', () => {
    const report = validateStudentCsv(file(',male,Adults,Adults A,,,,,,,,,'));

    expect(report.errors[0]).toMatchObject({ lineNumber: 2, column: 'full_name' });
    expect(report.valid).toEqual([]);
  });

  it('rejects an unknown gender', () => {
    const report = validateStudentCsv(file('Ade,other,Adults,Adults A,,,,,,,,,'));

    expect(report.errors[0]?.column).toBe('gender');
    expect(report.errors[0]?.message).toContain('other');
  });

  it('rejects an unknown category', () => {
    const report = validateStudentCsv(file('Ade,male,Grownups,Adults A,,,,,,,,,'));

    expect(report.errors[0]?.column).toBe('category');
  });

  it('accepts singular and plural category labels', () => {
    const report = validateStudentCsv(
      file('Ade,male,Adult,Adults A,,,,,,,,,', 'Bola,female,Youth,Youths A,,,,,,,,,'),
    );

    expect(report.valid.map((row) => row.categoryCode)).toEqual(['adults', 'youths']);
  });

  it('reports the correct line number, counting the header as row one', () => {
    const report = validateStudentCsv(file(ADULT, ADULT, ',male,Adults,Adults A,,,,,,,,,'));

    expect(report.errors[0]?.lineNumber).toBe(4);
  });

  it('rejects an out-of-range day or month of birth', () => {
    const report = validateStudentCsv(
      file('Ade,male,Adults,Adults A,32,3,,,,,,,', 'Bola,female,Adults,Adults A,4,13,,,,,,,'),
    );

    expect(report.errors.map((error) => error.column)).toEqual(['dob_day', 'dob_month']);
  });

  it('requires day and month together', () => {
    const report = validateStudentCsv(file('Ade,male,Adults,Adults A,14,,,,,,,,'));

    expect(report.errors[0]?.message).toContain('both day and month');
  });

  it('rejects a malformed phone but allows a blank one', () => {
    const bad = validateStudentCsv(file('Ade,male,Adults,Adults A,,,,0123,,,,,'));
    const blank = validateStudentCsv(file('Ade,male,Adults,Adults A,,,,,,,,,'));

    expect(bad.errors[0]?.column).toBe('phone');
    expect(blank.errors).toEqual([]);
  });

  it('rejects a malformed email', () => {
    const report = validateStudentCsv(file('Ade,male,Adults,Adults A,,,,,notanemail,,,,'));

    expect(report.errors[0]?.column).toBe('email');
  });
});

describe('category-conditional fields', () => {
  it('requires a guardian and full date of birth for children', () => {
    const report = validateStudentCsv(file('Tunde,male,Children,Children A,2,9,,,,,,,'));
    const columns = report.errors.map((error) => error.column);

    expect(columns).toContain('guardian_name');
    expect(columns).toContain('dob_year');
  });

  it('accepts a complete child row', () => {
    const report = validateStudentCsv(file(CHILD));

    expect(report.errors).toEqual([]);
    expect(report.valid[0]).toMatchObject({
      categoryCode: 'children',
      dobYear: 2016,
      guardianName: 'Ngozi Eze',
    });
  });

  it('does not require a guardian for adults', () => {
    expect(validateStudentCsv(file(ADULT)).errors).toEqual([]);
  });

  it('accepts an adult with no year of birth', () => {
    expect(validateStudentCsv(file(ADULT)).valid[0]?.dobYear).toBeNull();
  });
});

describe('duplicate detection', () => {
  it('warns about a repeat within the same file without rejecting it', () => {
    const report = validateStudentCsv(file(ADULT, ADULT));

    expect(report.errors).toEqual([]);
    expect(report.valid).toHaveLength(2);
    expect(report.duplicates[0]).toMatchObject({
      lineNumber: 3,
      reason: 'within_file',
      matchedLine: 2,
    });
  });

  it('warns when a row matches an existing student', () => {
    const existing: ExistingStudent[] = [
      { fullName: 'Adebayo Okafor', categoryCode: 'adults', dobDay: 14, dobMonth: 3 },
    ];
    const report = validateStudentCsv(file(ADULT), existing);

    expect(report.duplicates[0]).toMatchObject({ lineNumber: 2, reason: 'existing_student' });
  });

  it('treats the same name in a different category as distinct', () => {
    const existing: ExistingStudent[] = [
      { fullName: 'Adebayo Okafor', categoryCode: 'youths', dobDay: 14, dobMonth: 3 },
    ];

    expect(validateStudentCsv(file(ADULT), existing).duplicates).toEqual([]);
  });

  it('treats the same name with a different birthday as distinct', () => {
    const existing: ExistingStudent[] = [
      { fullName: 'Adebayo Okafor', categoryCode: 'adults', dobDay: 1, dobMonth: 1 },
    ];

    expect(validateStudentCsv(file(ADULT), existing).duplicates).toEqual([]);
  });

  it('matches case-insensitively', () => {
    const existing: ExistingStudent[] = [
      { fullName: 'ADEBAYO OKAFOR', categoryCode: 'adults', dobDay: 14, dobMonth: 3 },
    ];

    expect(validateStudentCsv(file(ADULT), existing).duplicates).toHaveLength(1);
  });
});

describe('parsing robustness', () => {
  it('handles quoted commas in a name and address', () => {
    const report = validateStudentCsv(
      file('"Okafor, Adebayo",male,Adults,Adults A,,,,,,"12 Road, Ibadan",,,'),
    );

    expect(report.valid[0]?.fullName).toBe('Okafor, Adebayo');
    expect(report.valid[0]?.address).toBe('12 Road, Ibadan');
  });

  it('ignores trailing blank lines', () => {
    const report = validateStudentCsv(`${file(ADULT)}\n\n\n`);

    expect(report.totalRows).toBe(1);
    expect(report.valid).toHaveLength(1);
  });

  it('normalises an international phone to local form', () => {
    const report = validateStudentCsv(file('Ade,male,Adults,Adults A,,,,+2348030001111,,,,,'));

    expect(report.valid[0]?.phone).toBe('08030001111');
  });

  it('tolerates untidy header casing and spacing', () => {
    const messy = 'Full Name,Gender,Category,Class\nAde,male,Adults,Adults A';

    expect(validateStudentCsv(messy).valid).toHaveLength(1);
  });

  it('reports every invalid row rather than stopping at the first', () => {
    const report = validateStudentCsv(
      file(',male,Adults,Adults A,,,,,,,,,', 'Bola,other,Adults,Adults A,,,,,,,,,'),
    );

    expect(report.errors).toHaveLength(2);
    expect(report.valid).toEqual([]);
  });
});

describe('csvTemplate', () => {
  it('produces a file that validates cleanly', () => {
    const report = validateStudentCsv(csvTemplate());

    expect(report.missingColumns).toEqual([]);
    expect(report.errors).toEqual([]);
    expect(report.valid).toHaveLength(2);
  });
});
