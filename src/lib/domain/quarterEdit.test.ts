import { describe, expect, it } from 'vitest';
import { judgeStartDate } from './quarterEdit';
describe('judgeStartDate', () => {
  const SAVED = '2026-08-02';

  it('is unchanged while the field still holds the saved date', () => {
    const v = judgeStartDate({ entered: SAVED, saved: SAVED });
    expect(v).toEqual({ changed: false, error: null, usable: false });
  });

  it('accepts a different Sunday', () => {
    const v = judgeStartDate({ entered: '2026-08-09', saved: SAVED });
    expect(v).toEqual({ changed: true, error: null, usable: true });
  });

  it('refuses a weekday that is not Sunday', () => {
    const v = judgeStartDate({ entered: '2026-08-10', saved: SAVED });
    expect(v.error).toBe('The year has to begin on a Sunday.');
    expect(v.usable).toBe(false);
  });

  it('treats a cleared field as changed but never usable', () => {
    // The crash this guards: "" differs from the saved date, so anything keyed on `changed` alone
    // went on to format an empty string as a date.
    const v = judgeStartDate({ entered: '', saved: SAVED });
    expect(v.changed).toBe(true);
    expect(v.usable).toBe(false);
    expect(v.error).toBeNull();
  });

  it('says nothing while a date is half-typed, but refuses to use it', () => {
    const v = judgeStartDate({ entered: '2026-08', saved: SAVED });
    expect(v.usable).toBe(false);
  });
});
