import type { Repository } from '@/lib/data/repository';
import { browserClient } from '@/lib/supabase/clients';
import type { Client } from '@/lib/supabase/typed';
import * as admin from './admin';
import * as core from './core';
import * as live from './live';
import * as prep from './prep';
import * as register from './register';
import * as students from './students';
import * as workforce from './workforce';

/**
 * Every screen reaches the database through this one object, and every query it makes passes through
 * RLS. A workforce member's results are already scoped to their class without any query saying so,
 * which is why the methods here read the same whoever is signed in.
 *
 * The client is created lazily and reused: `createBrowserClient` returns one instance per document,
 * and building a new one per call would re-read the session cookie every time.
 */
export class SupabaseRepository implements Repository {
  #client: Client | undefined;

  constructor(client?: Client) {
    this.#client = client;
  }

  get client(): Client {
    this.#client ??= browserClient() as Client;
    return this.#client;
  }

  getSessionUser: Repository['getSessionUser'] = () => core.getSessionUser(this.client);

  getSessionBootstrap: Repository['getSessionBootstrap'] = (today) =>
    core.getSessionBootstrap(this.client, today);

  getActiveSchoolYear: Repository['getActiveSchoolYear'] = () =>
    core.getActiveSchoolYear(this.client);

  listSchoolYears: Repository['listSchoolYears'] = () => core.listSchoolYears(this.client);

  getAdminOverview: Repository['getAdminOverview'] = (today) =>
    admin.getAdminOverview(this.client, today);

  getSundayActivity: Repository['getSundayActivity'] = (yearId, sundayDate) =>
    admin.getSundayActivity(this.client, yearId, sundayDate);

  getLiveAttendance: Repository['getLiveAttendance'] = (sundayDate) =>
    live.getLiveAttendance(this.client, sundayDate);

  watchLiveAttendance: Repository['watchLiveAttendance'] = (sundayDate, handlers) =>
    live.watchLiveAttendance(this.client, sundayDate, handlers);

  updateYearAllowances: Repository['updateYearAllowances'] = (yearId, free, weekly) =>
    admin.updateYearAllowances(this.client, yearId, free, weekly);

  createSchoolYear: Repository['createSchoolYear'] = (input) =>
    admin.createSchoolYear(this.client, input);

  renameSchoolYear: Repository['renameSchoolYear'] = (yearId, label) =>
    admin.renameSchoolYear(this.client, yearId, label);

  listQuarterUsage: Repository['listQuarterUsage'] = (yearId) =>
    admin.listQuarterUsage(this.client, yearId);

  setQuarterLessonCounts: Repository['setQuarterLessonCounts'] = (
    yearId,
    counts,
    firstSunday,
    discardRecords,
  ) => admin.setQuarterLessonCounts(this.client, yearId, counts, firstSunday, discardRecords);

  activateSchoolYear: Repository['activateSchoolYear'] = (yearId) =>
    admin.activateSchoolYear(this.client, yearId);

  listReshuffleCandidates: Repository['listReshuffleCandidates'] = (categoryId, yearId) =>
    admin.listReshuffleCandidates(this.client, categoryId, yearId);

  commitReshuffle: Repository['commitReshuffle'] = (input) =>
    admin.commitReshuffle(this.client, input);

  createClass: Repository['createClass'] = (input) => admin.createClass(this.client, input);

  updateClass: Repository['updateClass'] = (classId, input) =>
    admin.updateClass(this.client, classId, input);

  setClassArchived: Repository['setClassArchived'] = (classId, isArchived) =>
    admin.setClassArchived(this.client, classId, isArchived);

  listArchivedClasses: Repository['listArchivedClasses'] = () =>
    admin.listArchivedClasses(this.client);

  listClassYears: Repository['listClassYears'] = (classId) =>
    admin.listClassYears(this.client, classId);

  listClassStudents: Repository['listClassStudents'] = (classId) =>
    admin.listClassStudents(this.client, classId);

  getRegisterGrid: Repository['getRegisterGrid'] = (classId, quarterId, today) =>
    admin.getRegisterGrid(this.client, classId, quarterId, today);

  listScoreRankings: Repository['listScoreRankings'] = (scope, quarterId) =>
    admin.listScoreRankings(this.client, scope, quarterId);

  listOfferingSummary: Repository['listOfferingSummary'] = (yearId, quarterId) =>
    admin.listOfferingSummary(this.client, yearId, quarterId);

  listQuarterReport: Repository['listQuarterReport'] = (yearId) =>
    admin.listQuarterReport(this.client, yearId);

  listVisitorsByClass: Repository['listVisitorsByClass'] = (yearId, quarterId) =>
    admin.listVisitorsByClass(this.client, yearId, quarterId);

  listFrequentAbsences: Repository['listFrequentAbsences'] = (yearId, quarterId) =>
    admin.listFrequentAbsences(this.client, yearId, quarterId);

  listWorkforceReport: Repository['listWorkforceReport'] = (yearId, quarterId) =>
    admin.listWorkforceReport(this.client, yearId, quarterId);

  listQuarters: Repository['listQuarters'] = (yearId) => core.listQuarters(this.client, yearId);

  getCurrentQuarter: Repository['getCurrentQuarter'] = (yearId, on) =>
    core.getCurrentQuarter(this.client, yearId, on);

  listCategories: Repository['listCategories'] = () => core.listCategories(this.client);

  listClasses: Repository['listClasses'] = (yearId, categoryId, options) =>
    core.listClasses(this.client, yearId, categoryId, options);

  getClass: Repository['getClass'] = (classId) => core.getClass(this.client, classId);

  listQuarterSessions: Repository['listQuarterSessions'] = (classId, quarterId) =>
    core.listQuarterSessions(this.client, classId, quarterId);

  getClassSession: Repository['getClassSession'] = (sessionId) =>
    core.getClassSession(this.client, sessionId);

  getSessionForDate: Repository['getSessionForDate'] = (classId, on) =>
    core.getSessionForDate(this.client, classId, on);

  getRoster: Repository['getRoster'] = (sessionId, classId) =>
    core.getRoster(this.client, sessionId, classId);

  getClassSummary: Repository['getClassSummary'] = (sessionId) =>
    core.getClassSummary(this.client, sessionId);

  saveRegisterEntry: Repository['saveRegisterEntry'] = (input) =>
    register.saveRegisterEntry(this.client, input);

  saveSessionOffering: Repository['saveSessionOffering'] = (sessionId, amount) =>
    register.saveSessionOffering(this.client, sessionId, amount);

  listSessionVisitors: Repository['listSessionVisitors'] = (sessionId, session) =>
    register.listSessionVisitors(this.client, sessionId, session);

  addVisitor: Repository['addVisitor'] = (input) => register.addVisitor(this.client, input);

  updateVisitor: Repository['updateVisitor'] = (visitorId, input) =>
    register.updateVisitor(this.client, visitorId, input);

  saveVisitorAttendance: Repository['saveVisitorAttendance'] = (input) =>
    register.saveVisitorAttendance(this.client, input);

  convertVisitorToStudent: Repository['convertVisitorToStudent'] = (visitorId, classId) =>
    register.convertVisitorToStudent(this.client, visitorId, classId);

  listClassVisitors: Repository['listClassVisitors'] = (classId) =>
    register.listClassVisitors(this.client, classId);

  getQuarterClassSummary: Repository['getQuarterClassSummary'] = (classId, quarterId, today) =>
    students.getQuarterClassSummary(this.client, classId, quarterId, today);

  listRosterChanges: Repository['listRosterChanges'] = (classId) =>
    students.listRosterChanges(this.client, classId);

  removeFromClass: Repository['removeFromClass'] = (studentId, classId, reason) =>
    students.removeFromClass(this.client, studentId, classId, reason);

  moveStudent: Repository['moveStudent'] = (studentId, toClassId) =>
    students.moveStudent(this.client, studentId, toClassId);

  findNameMatch: Repository['findNameMatch'] = (fullName, excludeStudentId) =>
    students.findNameMatch(this.client, fullName, excludeStudentId);

  findContactMatches: Repository['findContactMatches'] = (input) =>
    students.findContactMatches(this.client, input);

  listStudents: Repository['listStudents'] = (query) => students.listStudents(this.client, query);

  getStudent: Repository['getStudent'] = (studentId) => students.getStudent(this.client, studentId);

  getStudentDetail: Repository['getStudentDetail'] = (studentId, schoolYearId) =>
    students.getStudentDetail(this.client, studentId, schoolYearId);

  listStudentSessions: Repository['listStudentSessions'] = (studentId, today) =>
    students.listStudentSessions(this.client, studentId, today);

  createStudent: Repository['createStudent'] = (input, classId) =>
    students.createStudent(this.client, input, classId);

  updateStudent: Repository['updateStudent'] = (studentId, input) =>
    students.updateStudent(this.client, studentId, input);

  archiveStudent: Repository['archiveStudent'] = (studentId, isActive) =>
    students.archiveStudent(this.client, studentId, isActive);

  deleteStudent: Repository['deleteStudent'] = (studentId) =>
    students.deleteStudent(this.client, studentId);

  countStudentRecords: Repository['countStudentRecords'] = (studentId) =>
    students.countStudentRecords(this.client, studentId);

  listClassSessionSummaries: Repository['listClassSessionSummaries'] = (classId, quarterId, today) =>
    students.listClassSessionSummaries(this.client, classId, quarterId, today);

  listEnrollments: Repository['listEnrollments'] = (studentId) =>
    students.listEnrollments(this.client, studentId);

  listOpenEnrollments: Repository['listOpenEnrollments'] = (studentIds) =>
    students.listOpenEnrollments(this.client, studentIds);

  enrollStudent: Repository['enrollStudent'] = (studentId, classId) =>
    students.enrollStudent(this.client, studentId, classId);

  endEnrollment: Repository['endEnrollment'] = (enrollmentId, reason) =>
    students.endEnrollment(this.client, enrollmentId, reason);

  getStudentTotals: Repository['getStudentTotals'] = (studentId, quarterId) =>
    students.getStudentTotals(this.client, studentId, quarterId);

  countAttendedSundays: Repository['countAttendedSundays'] = (studentIds) =>
    students.countAttendedSundays(this.client, studentIds);

  listWorkforce: Repository['listWorkforce'] = (yearId) =>
    workforce.listWorkforce(this.client, yearId);

  getProfile: Repository['getProfile'] = (profileId) => workforce.getProfile(this.client, profileId);

  updateProfileName: Repository['updateProfileName'] = (profileId, input) =>
    workforce.updateProfileName(this.client, profileId, input);

  assignToClass: Repository['assignToClass'] = (profileId, classId, position) =>
    workforce.assignToClass(this.client, profileId, classId, position);

  unassignFromClass: Repository['unassignFromClass'] = (profileId) =>
    workforce.unassignFromClass(this.client, profileId);

  listProfileRoles: Repository['listProfileRoles'] = (profileId) =>
    workforce.listProfileRoles(this.client, profileId);

  setAdminRole: Repository['setAdminRole'] = (profileId, isAdmin) =>
    workforce.setAdminRole(this.client, profileId, isAdmin);

  listAdministrators: Repository['listAdministrators'] = () =>
    workforce.listAdministrators(this.client);

  removeAdminRole: Repository['removeAdminRole'] = (profileId, role) =>
    workforce.removeAdminRole(this.client, profileId, role);

  listClassWorkforce: Repository['listClassWorkforce'] = (classId) =>
    workforce.listClassWorkforce(this.client, classId);

  listWorkforceRows: Repository['listWorkforceRows'] = (yearId) =>
    workforce.listWorkforceRows(this.client, yearId);

  getWorkerDetail: Repository['getWorkerDetail'] = (profileId, yearId) =>
    workforce.getWorkerDetail(this.client, profileId, yearId);

  setAlwaysRemote: Repository['setAlwaysRemote'] = (profileId, isAlwaysRemote) =>
    workforce.setAlwaysRemote(this.client, profileId, isAlwaysRemote);

  importWorkers: Repository['importWorkers'] = (rows) => workforce.importWorkers(this.client, rows);

  listInvitations: Repository['listInvitations'] = () => workforce.listInvitations(this.client);

  resendInvitation: Repository['resendInvitation'] = (invitationId) =>
    workforce.resendInvitation(this.client, invitationId);

  listPrepSessions: Repository['listPrepSessions'] = (yearId) =>
    prep.listPrepSessions(this.client, yearId);

  getPrepSession: Repository['getPrepSession'] = (sessionId) =>
    prep.getPrepSession(this.client, sessionId);

  startPrepSession: Repository['startPrepSession'] = (sessionId) =>
    prep.startPrepSession(this.client, sessionId);

  endPrepSession: Repository['endPrepSession'] = (sessionId) =>
    prep.endPrepSession(this.client, sessionId);

  setPrepSessionMode: Repository['setPrepSessionMode'] = (sessionId, mode) =>
    prep.setPrepSessionMode(this.client, sessionId, mode);

  addPrepSession: Repository['addPrepSession'] = (yearId, on) =>
    prep.addPrepSession(this.client, yearId, on);

  removePrepSession: Repository['removePrepSession'] = (sessionId) =>
    prep.removePrepSession(this.client, sessionId);

  listPrepAttendance: Repository['listPrepAttendance'] = (sessionId) =>
    prep.listPrepAttendance(this.client, sessionId);

  getPrepDay: Repository['getPrepDay'] = (yearId, on) => prep.getPrepDay(this.client, yearId, on);

  markPrepAttendance: Repository['markPrepAttendance'] = (sessionId, profileId, status) =>
    prep.markPrepAttendance(this.client, sessionId, profileId, status);

  getPrepStanding: Repository['getPrepStanding'] = (profileId, yearId) =>
    prep.getPrepStanding(this.client, profileId, yearId);

  listPassRequests: Repository['listPassRequests'] = (sessionId) =>
    prep.listPassRequests(this.client, sessionId);


  getNextPrepSession: Repository['getNextPrepSession'] = (yearId, today) =>
    prep.getNextPrepSession(this.client, yearId, today);

  getPrepRoomAccess: Repository['getPrepRoomAccess'] = (profileId, sessionId) =>
    prep.getPrepRoomAccess(this.client, profileId, sessionId);

  requestOnlineThursday: Repository['requestOnlineThursday'] = (sessionId, profileId) =>
    prep.requestOnlineThursday(this.client, sessionId, profileId);

  approvePassRequest: Repository['approvePassRequest'] = (requestId, approvedBy) =>
    prep.approvePassRequest(this.client, requestId, approvedBy);

  declinePassRequest: Repository['declinePassRequest'] = (requestId) =>
    prep.declinePassRequest(this.client, requestId);

  listPendingPassRequests: Repository['listPendingPassRequests'] = (sessionId, yearId) =>
    prep.listPendingPassRequests(this.client, sessionId, yearId);

  countPendingPassRequests: Repository['countPendingPassRequests'] = (yearId, on) =>
    prep.countPendingPassRequests(this.client, yearId, on);

  releaseOnlineThursday: Repository['releaseOnlineThursday'] = (sessionId, profileId) =>
    prep.releaseOnlineThursday(this.client, sessionId, profileId);

  grantExtraPass: Repository['grantExtraPass'] = (sessionId, profileId, grantedBy) =>
    prep.grantExtraPass(this.client, sessionId, profileId, grantedBy);

  countAdminGrants: Repository['countAdminGrants'] = (sessionId, grantedBy) =>
    prep.countAdminGrants(this.client, sessionId, grantedBy);

  countWeeklyGrants: Repository['countWeeklyGrants'] = (sessionId) =>
    prep.countWeeklyGrants(this.client, sessionId);

  listSundayAttendance: Repository['listSundayAttendance'] = (yearId, on) =>
    prep.listSundayAttendance(this.client, yearId, on);

  markSundayAttendance: Repository['markSundayAttendance'] = (yearId, profileId, on, status) =>
    prep.markSundayAttendance(this.client, yearId, profileId, on, status);
}
