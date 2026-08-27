/**
 * The message to show someone when something failed.
 *
 * Repository errors already carry wording written for a workforce member. Anything else — a network
 * failure, a bug — has no message worth showing, so it gets a sentence that says what to do instead
 * of exposing internals.
 *
 * `fallback` should name the action that failed: "Could not save the register" tells someone what to
 * retry, where "Something went wrong" does not.
 */
export function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) {
    const message = error.message.trim();

    // A thrown Error with an empty message is a bug, not something to show blank.
    if (message === '') return fallback;

    // Anything that still reads like machine output is not fit to show, whatever threw it.
    if (isTechnical(message)) return fallback;

    return message;
  }

  // Strings get thrown occasionally; objects and undefined never carry anything useful.
  if (typeof error === 'string' && error.trim() !== '' && !isTechnical(error)) return error;

  return fallback;
}

const TECHNICAL_MARKERS = [
  'violates',
  'constraint',
  'duplicate key',
  'syntax error',
  'relation "',
  'column "',
  'null value in',
  'permission denied for',
  'JWT',
  'PGRST',
  'fetch failed',
  'NetworkError',
  'ECONNREFUSED',
  'Unexpected token',
  'undefined is not',
  'null is not',
  'Cannot read propert',
];

function isTechnical(message: string): boolean {
  return TECHNICAL_MARKERS.some((marker) => message.includes(marker));
}

/** True when the failure is the network rather than the request, so the wording can say so. */
export function isOffline(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  if (!(error instanceof Error)) return false;

  return (
    error.name === 'TypeError' &&
    ['fetch', 'network', 'Failed to fetch'].some((marker) => error.message.includes(marker))
  );
}

/** A failure to load, worded so the reader knows whether to retry or fix something. */
export function loadFailureMessage(error: unknown, what: string): string {
  if (isOffline(error)) {
    return `Could not load ${what} — you appear to be offline. It will work once you reconnect.`;
  }
  return errorMessage(error, `Could not load ${what}. Try again.`);
}

/**
 * A failure to save, which matters more than a failure to load: the person may not realise their
 * work was lost, so the wording says explicitly that nothing was recorded.
 *
 * `action` is a verb phrase naming what was attempted — "save the register", "archive the student".
 */
export function saveFailureMessage(error: unknown, action: string): string {
  if (isOffline(error)) {
    return `Could not ${action} — you appear to be offline. Reconnect and try again; nothing has been changed.`;
  }
  return errorMessage(error, `Could not ${action}. Nothing has been changed.`);
}
