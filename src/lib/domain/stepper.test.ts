import { describe, expect, it } from 'vitest';
import { clampStep, moveIndex, nextStep, parseStepInput } from './stepper';

const bounds = { min: 0, max: 20 };

describe('clampStep', () => {
  it('holds a value inside its bounds', () => {
    expect(clampStep(12, bounds)).toBe(12);
    expect(clampStep(0, bounds)).toBe(0);
    expect(clampStep(20, bounds)).toBe(20);
  });

  it('clamps beyond either bound', () => {
    expect(clampStep(99, bounds)).toBe(20);
    expect(clampStep(-5, bounds)).toBe(0);
  });

  it('truncates fractions and rejects non-finite input', () => {
    expect(clampStep(12.9, bounds)).toBe(12);
    expect(clampStep(Number.NaN, bounds)).toBe(0);
    expect(clampStep(Number.POSITIVE_INFINITY, bounds)).toBe(0);
  });
});

describe('parseStepInput', () => {
  it('treats an empty field as no value rather than zero', () => {
    expect(parseStepInput('', bounds)).toBeNull();
    expect(parseStepInput('   ', bounds)).toBeNull();
  });

  it('clamps typed values above the maximum', () => {
    expect(parseStepInput('99', bounds)).toBe(20);
    expect(parseStepInput('21', bounds)).toBe(20);
  });

  it('rejects non-numeric input', () => {
    expect(parseStepInput('abc', bounds)).toBeNull();
  });
});

describe('nextStep', () => {
  it('steps up and down within bounds', () => {
    expect(nextStep(10, 1, bounds)).toBe(11);
    expect(nextStep(10, -1, bounds)).toBe(9);
  });

  it('stops at each bound', () => {
    expect(nextStep(20, 1, bounds)).toBe(20);
    expect(nextStep(0, -1, bounds)).toBe(0);
  });

  it('starts from the minimum when no value is set', () => {
    expect(nextStep(null, 1, bounds)).toBe(1);
    expect(nextStep(null, -1, bounds)).toBe(0);
  });
});

describe('moveIndex', () => {
  it('wraps in both directions', () => {
    expect(moveIndex(0, -1, 3)).toBe(2);
    expect(moveIndex(2, 1, 3)).toBe(0);
    expect(moveIndex(1, 1, 3)).toBe(2);
  });

  it('is safe on an empty list', () => {
    expect(moveIndex(0, 1, 0)).toBe(0);
  });
});
