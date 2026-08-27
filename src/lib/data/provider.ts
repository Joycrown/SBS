import type { Repository } from './repository';
import { SupabaseRepository } from './supabase/repository';

let instance: Repository | null = null;

export function getRepository(): Repository {
  instance ??= new SupabaseRepository();
  return instance;
}

/** Replaces the repository, for tests that need to drive a screen without a database. */
export function setRepository(next: Repository | null): void {
  instance = next;
}
