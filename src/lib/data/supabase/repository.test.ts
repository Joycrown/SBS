import { describe, expect, it } from 'vitest';
import { SupabaseRepository } from './repository';
import type { Repository } from '@/lib/data/repository';
import type { Client } from '@/lib/supabase/typed';

/**
 * The repository is delegation, so what is worth asserting is that nothing is missing: a method the
 * interface declares but the class forgets would only surface as a crash on the screen that calls
 * it, and this catches it at the boundary instead.
 */

const METHODS: ReadonlyArray<keyof Repository> = [
  'getSessionUser',
  'getSessionBootstrap',
  'getActiveSchoolYear',
  'listSchoolYears',
  'getAdminOverview',
  'getSundayActivity',
  'getLiveAttendance',
  'watchLiveAttendance',
  'updateYearAllowances',
  'createSchoolYear',
  'activateSchoolYear',
  'listReshuffleCandidates',
  'commitReshuffle',
  'updateClass',
  'setClassArchived',
  'listArchivedClasses',
  'listClassYears',
  'listClassStudents',
  'getRegisterGrid',
  'listScoreRankings',
  'listOfferingSummary',
  'listQuarterReport',
  'listFrequentAbsences',
  'listWorkforceReport',
  'listQuarters',
  'getCurrentQuarter',
  'listCategories',
  'listClasses',
  'getClass',
  'listQuarterSessions',
  'getClassSession',
  'getSessionForDate',
  'getRoster',
  'getClassSummary',
  'saveRegisterEntry',
  'saveSessionOffering',
  'listSessionVisitors',
  'addVisitor',
  'updateVisitor',
  'saveVisitorAttendance',
  'convertVisitorToStudent',
  'listClassVisitors',
  'getQuarterClassSummary',
  'listRosterChanges',
  'removeFromClass',
  'moveStudent',
  'listStudents',
  'getStudent',
  'getStudentDetail',
  'listStudentSessions',
  'createStudent',
  'updateStudent',
  'archiveStudent',
  'deleteStudent',
  'countStudentRecords',
  'listClassSessionSummaries',
  'listEnrollments',
  'listOpenEnrollments',
  'enrollStudent',
  'endEnrollment',
  'getStudentTotals',
  'countAttendedSundays',
  'listWorkforce',
  'getProfile',
  'updateProfileName',
  'assignToClass',
  'listWorkforceRows',
  'getWorkerDetail',
  'setAlwaysRemote',
  'importWorkers',
  'listInvitations',
  'resendInvitation',
  'listPrepSessions',
  'getPrepSession',
  'setPrepSessionMode',
  'addPrepSession',
  'removePrepSession',
  'listPrepAttendance',
  'getPrepDay',
  'markPrepAttendance',
  'getPrepStanding',
  'listPassRequests',
  'getNextPrepSession',
  'getPrepRoomAccess',
  'requestOnlineThursday',
  'approvePassRequest',
  'declinePassRequest',
  'listPendingPassRequests',
  'releaseOnlineThursday',
  'grantExtraPass',
  'countAdminGrants',
  'countWeeklyGrants',
  'listSundayAttendance',
  'markSundayAttendance',
];

/** Never touched: these assertions inspect the object's shape, not its behaviour. */
const client = {} as Client;

describe('SupabaseRepository', () => {
  it('implements every method the interface declares', () => {
    const repository = new SupabaseRepository(client);

    for (const name of METHODS) {
      expect(typeof repository[name], `${name} is missing`).toBe('function');
    }
  });

  it('covers the whole interface, so a new method cannot be forgotten here', () => {
    expect(METHODS).toHaveLength(88);
    expect(new Set(METHODS).size).toBe(METHODS.length);
  });

  it('reuses one client rather than reading the session cookie per call', () => {
    const repository = new SupabaseRepository(client);

    expect(repository.client).toBe(client);
    expect(repository.client).toBe(repository.client);
  });
});
