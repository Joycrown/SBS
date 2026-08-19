import type { Repository } from './repository';
import { MockRepository } from './mock/repository';

let instance: Repository | null = null;

export function getRepository(): Repository {
  if (instance !== null) return instance;

  const source = process.env.NEXT_PUBLIC_DATA_SOURCE ?? 'mock';

  if (source !== 'mock') {
    // TODO: return SupabaseRepository once SBS-80 wires the backend.
    throw new Error(`Data source "${source}" is not implemented yet`);
  }

  instance = new MockRepository();
  return instance;
}

export function setRepository(next: Repository | null): void {
  instance = next;
}
