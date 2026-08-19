export interface StepperBounds {
  min: number;
  max: number;
}

export function clampStep(value: number, { min, max }: StepperBounds): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(Math.max(Math.trunc(value), min), max);
}

/** Parses partial keyboard input, returning null while the field is legitimately empty. */
export function parseStepInput(raw: string, bounds: StepperBounds): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;

  return clampStep(parsed, bounds);
}

export function nextStep(value: number | null, direction: 1 | -1, bounds: StepperBounds): number {
  const base = value ?? bounds.min;
  return clampStep(base + direction, bounds);
}

export function moveIndex(current: number, direction: 1 | -1, length: number): number {
  if (length === 0) return 0;
  return (current + direction + length) % length;
}
