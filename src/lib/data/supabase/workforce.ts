import type {
  AppRole,
  ClassAssignment,
  ClassPosition,
  Invitation,
  Profile,
  Uuid,
} from '@/lib/data/types';
import type {
  AdministratorRow,
  CreateWorkerInput,
  InvitationRow,
  UpdateProfileNameInput,
  WorkerDetail,
  WorkerImportOutcome,
  WorkforceRow,
} from '@/lib/data/repository';
import {
  toClassAssignment,
  toInvitation,
  toPrepAttendance,
  toPrepSession,
  toProfile,
  toSundayAttendance,
} from '@/lib/supabase/mappers';
import { embedded, unwrap, unwrapMaybe, type Client, type Row } from '@/lib/supabase/typed';
import {
  byName,
  readAll,
  requireActiveYearId,
  standingFrom,
  standingInputs,
  today,
} from './shared';

export const INVITATION_DAYS = 14;

export async function listWorkforce(
  client: Client,
  schoolYearId: Uuid,
): Promise<Array<{ profile: Profile; assignment: ClassAssignment | null }>> {
  // Together, with the assignments matched to the workforce below rather than asked for by every
  // profile's id, which had to wait for the profiles to arrive.
  const [{ profiles }, assignmentResult] = await Promise.all([
    workforceProfiles(client),
    client.from('class_assignments').select('*').eq('school_year_id', schoolYearId),
  ]);
  if (profiles.length === 0) return [];

  const assignments = unwrap(assignmentResult, 'Loading class assignments');

  return profiles.map((row) => {
    const assignment = assignments.find((entry) => entry.profile_id === row.id);
    return {
      profile: toProfile(row),
      assignment: assignment === undefined ? null : toClassAssignment(assignment),
    };
  });
}

/**
 * Sundays the school has held this year to date: what a worker's Sunday attendance is out of.
 *
 * Every class shares one calendar, so each date appears once per class and is counted once. Paged,
 * because a year of every class's Sundays passes the API's 1,000-row limit by the third quarter, and
 * the dates in the rows that never arrived went uncounted.
 */
async function countSundaysHeld(client: Client, schoolYearId: Uuid): Promise<number> {
  const rows = await readAll(
    (from, to) =>
      client
        .from('class_sessions')
        .select('session_date, classes!inner(school_year_id)', { count: 'exact' })
        .eq('classes.school_year_id', schoolYearId)
        .lte('session_date', today())
        .order('id')
        .range(from, to),
    'Counting Sundays held',
  );

  return new Set(rows.map((row) => row.session_date)).size;
}

/**
 * Everyone holding the workforce role, with the ids of those who also hold the admin role.
 *
 * The workforce role alone decides it, whatever else someone holds. Super Admins used to be left
 * out even when they also carried it, on the reasoning that administering the school is not
 * teaching in it — but a Super Admin who still sits Thursday prep and serves on Sunday then
 * vanished from the roster and the marking list the day they were promoted, with no way to record
 * them. A Super Admin who is not part of the workforce simply does not hold the role.
 *
 * Decided here rather than in each caller, so the roster, the reports and the attendance marking
 * cannot disagree about who the workforce is.
 */
async function workforceProfiles(
  client: Client,
): Promise<{ profiles: Array<Row<'profiles'>>; adminIds: Set<Uuid> }> {
  const rows = unwrap(
    await client
      .from('profiles')
      .select('*, profile_roles!inner(role), all_roles:profile_roles(role)')
      .eq('profile_roles.role', 'workforce')
      .order('full_name'),
    'Loading the workforce',
  );

  const rolesOf = (row: (typeof rows)[number]): string[] =>
    embedded<Array<{ role: string }>>(row.all_roles).map((entry) => entry.role);

  return {
    profiles: rows as Array<Row<'profiles'>>,
    // Super Admins too: they can mark attendance, which is what the badge on the roster says.
    adminIds: new Set(
      rows
        .filter((row) => rolesOf(row).some((role) => role === 'admin' || role === 'super_admin'))
        .map((row) => row.id as Uuid),
    ),
  };
}

/** Whether one profile holds the Super Admin role. */
async function isSuperAdmin(client: Client, profileId: Uuid): Promise<boolean> {
  const rows = unwrap(
    await client
      .from('profile_roles')
      .select('role')
      .eq('profile_id', profileId)
      .eq('role', 'super_admin'),
    'Checking the roles',
  );

  return rows.length > 0;
}

export async function getProfile(client: Client, profileId: Uuid): Promise<Profile | null> {
  const row = unwrapMaybe(
    await client.from('profiles').select('*').eq('id', profileId).maybeSingle(),
    'Loading the profile',
  );
  return row === null ? null : toProfile(row);
}

/**
 * Corrects a name. The policies decide who: anyone their own (`profiles_self_update`, held to the
 * name by migration 0032), a Super Admin anyone's (`profiles_admin_write`). A refused update finds
 * no row it may change, and says so rather than reporting a missing record.
 */
export async function updateProfileName(
  client: Client,
  profileId: Uuid,
  input: UpdateProfileNameInput,
): Promise<Profile> {
  // Spaces tidied, since names are typed on phones: a double space or a trailing one is never meant.
  const fullName = input.fullName.trim().replace(/\s+/g, ' ');
  if (fullName === '') throw new Error('Enter a name.');
  const surname = input.surname?.trim().replace(/\s+/g, ' ') ?? '';

  const rows = unwrap(
    await client
      .from('profiles')
      .update({ full_name: fullName, surname: surname === '' ? null : surname })
      .eq('id', profileId)
      .select('*'),
    'Saving the name',
  );

  const row = rows[0];
  if (row === undefined) throw new Error('You can only change your own name.');
  return toProfile(row);
}

export async function listWorkforceRows(
  client: Client,
  schoolYearId: Uuid,
): Promise<WorkforceRow[]> {
  /*
   * Everything in one round trip.
   *
   * The assignments and prep records used to be narrowed to the workforce by profile id, and the
   * prep records to the year's Thursdays by session id, so each waited on those lists — three round
   * trips one after the other, on a screen the Super Admin opens every week. They are now narrowed
   * by year, through a join where they need one, and matched to each worker below, which leaves out
   * anyone not on the workforce just the same.
   */
  const [workforce, assignments, prepSessions, sundays, held, prepAttendance, inputs] =
    await Promise.all([
      workforceProfiles(client),
      client
        .from('class_assignments')
        .select('*, classes!inner(name)')
        .eq('school_year_id', schoolYearId),
      // Sessions to date, not the whole year: "3 of 40" would read as 37 missed Thursdays when 37
      // of them have not happened yet.
      client
        .from('prep_sessions')
        .select('id')
        .eq('school_year_id', schoolYearId)
        .lte('session_date', today()),
      // A year of everyone's marks passes the API's 1,000-row limit by mid-year, so these two are
      // paged; taking one request's worth left later workers with too few Sundays and Thursdays.
      readAll(
        (from, to) =>
          client
            .from('sunday_attendance')
            .select('profile_id, session_date, status', { count: 'exact' })
            .eq('school_year_id', schoolYearId)
            .order('id')
            .range(from, to),
        'Loading Sunday attendance',
      ),
      countSundaysHeld(client, schoolYearId),
      // The same Thursdays as above, through the join rather than by their ids.
      readAll(
        (from, to) =>
          client
            .from('prep_attendance')
            .select('profile_id, status, prep_sessions!inner(school_year_id, session_date)', {
              count: 'exact',
            })
            .eq('prep_sessions.school_year_id', schoolYearId)
            .lte('prep_sessions.session_date', today())
            .order('id')
            .range(from, to),
        'Loading prep attendance',
      ),
      standingInputs(client, schoolYearId),
    ]);

  const { profiles, adminIds } = workforce;
  if (profiles.length === 0) return [];

  const domain = profiles.map(toProfile);
  const assignmentRows = unwrap(assignments, 'Loading class assignments');
  const prepSessionIds = unwrap(prepSessions, 'Loading prep sessions').map((row) => row.id);
  return domain
    .map<WorkforceRow>((profile) => {
      const assignment = assignmentRows.find((row) => row.profile_id === profile.id);
      const prep = prepAttendance.filter((row) => row.profile_id === profile.id);
      const sunday = sundays.filter((row) => row.profile_id === profile.id);

      return {
        profile,
        assignment: assignment === undefined ? null : toClassAssignment(assignment),
        className:
          assignment === undefined
            ? null
            : embedded<{ name: string }>(assignment.classes).name,
        isAdmin: adminIds.has(profile.id),
        standing: standingFrom(profile, inputs),
        prepAttendedCount: prep.filter((row) => row.status !== 'absent').length,
        prepSessionCount: prepSessionIds.length,
        sundayAttendedCount: sunday.filter((row) => row.status !== 'absent').length,
        sundaySessionCount: held,
      };
    })
    .sort((a, b) => byName(a.profile, b.profile));
}

export async function getWorkerDetail(
  client: Client,
  profileId: Uuid,
  schoolYearId: Uuid,
): Promise<WorkerDetail | null> {
  /*
   * Everything in one round trip. This used to read the profile, then the rest, then the prep
   * records for the Thursdays that had come back, then the standing — four round trips one after
   * the other. Every read is keyed on the ids passed in, the prep records reach the year's Thursdays
   * through a join, and the standing's reads go out with the rest.
   */
  const [
    profileResult,
    assignments,
    prepSessions,
    sundays,
    sundaysHeld,
    invitations,
    prepAttendance,
    inputs,
  ] = await Promise.all([
    client.from('profiles').select('*').eq('id', profileId).maybeSingle(),
    client
      .from('class_assignments')
      .select('*, classes!inner(name), school_years!inner(label)')
      .eq('profile_id', profileId),
    // Only Thursdays that have happened. A year has 56, and counting attendance against all of
    // them would report someone as having missed sessions that have not taken place.
    client
      .from('prep_sessions')
      .select('*')
      .eq('school_year_id', schoolYearId)
      .lte('session_date', today())
      .order('session_date', { ascending: false }),
    client
      .from('sunday_attendance')
      .select('*')
      .eq('profile_id', profileId)
      .order('session_date', { ascending: false }),
    countSundaysHeld(client, schoolYearId),
    // The latest only: a resend updates the row it has, but nothing promises there is just one.
    client
      .from('invitations')
      .select('*')
      .eq('profile_id', profileId)
      .order('created_at', { ascending: false })
      .limit(1),
    // The Thursdays above, through the join rather than by their ids.
    client
      .from('prep_attendance')
      .select('*, prep_sessions!inner(school_year_id, session_date)')
      .eq('profile_id', profileId)
      .eq('prep_sessions.school_year_id', schoolYearId)
      .lte('prep_sessions.session_date', today()),
    // Read whether or not they turn out to be always remote, which only the profile says: an exempt
    // standing ignores them, and waiting to find out would put the round trip back.
    standingInputs(client, schoolYearId, profileId),
  ]);

  const profile = unwrapMaybe(profileResult, 'Loading the profile');
  if (profile === null) return null;

  const assignmentRows = unwrap(assignments, 'Loading class assignments');
  const invitationRow = unwrap(invitations, 'Loading the invitation')[0];
  const prepSessionRows = unwrap(prepSessions, 'Loading prep sessions');
  const prepRecords = unwrap(prepAttendance, 'Loading prep attendance');

  const current = assignmentRows.find((row) => row.school_year_id === schoolYearId);
  const domain = toProfile(profile);

  return {
    profile: domain,
    classId: current?.class_id ?? null,
    className: current === undefined ? null : embedded<{ name: string }>(current.classes).name,
    position: current?.position ?? null,
    standing: standingFrom(domain, inputs),
    prep: prepSessionRows.map((session) => {
      const record = prepRecords.find((row) => row.prep_session_id === session.id);
      return {
        session: toPrepSession(session),
        record: record === undefined ? null : toPrepAttendance(record),
      };
    }),
    sundays: unwrap(sundays, 'Loading Sunday attendance').map(toSundayAttendance),
    sundaysHeld,
    assignmentHistory: assignmentRows.map((row) => ({
      assignment: toClassAssignment(embedded<Row<'class_assignments'>>(row)),
      className: embedded<{ name: string }>(row.classes).name,
      yearLabel: embedded<{ label: string }>(row.school_years).label,
    })),
    invitation: invitationRow === undefined ? null : toInvitation(invitationRow),
  };
}

export async function setAlwaysRemote(
  client: Client,
  profileId: Uuid,
  isAlwaysRemote: boolean,
): Promise<Profile> {
  // Existing attendance is untouched: the flag changes eligibility, not history.
  const row = unwrap(
    await client
      .from('profiles')
      .update({ is_always_remote: isAlwaysRemote })
      .eq('id', profileId)
      .select('*')
      .single(),
    'Saving the remote setting',
  );

  return toProfile(row);
}

/**
 * Puts a worker in a class for the active year, or moves them.
 *
 * DECISIONS.md allows one class per person per year, enforced by a unique index on
 * `(profile_id, school_year_id)`. So this upserts rather than inserts: reassigning is the same act as
 * assigning, and refusing the second would mean unassigning first for no reason.
 *
 * Past years are untouched — the assignment history is a record of where someone taught.
 */
export async function assignToClass(
  client: Client,
  profileId: Uuid,
  classId: Uuid,
  position: ClassPosition,
): Promise<ClassAssignment> {
  // Enforced here, not only by leaving them off the pick lists. A Super Admin administers the
  // school rather than teaching in it, and a rule that lives in a filter is a rule any other
  // caller can miss.
  if (await isSuperAdmin(client, profileId)) {
    throw new Error(
      'A Super Admin administers the school rather than teaching in it, so they cannot be assigned to a class.',
    );
  }

  const schoolYearId = await requireActiveYearId(client);

  const row = unwrap(
    await client
      .from('class_assignments')
      .upsert(
        {
          profile_id: profileId,
          class_id: classId,
          school_year_id: schoolYearId,
          position,
        },
        { onConflict: 'profile_id,school_year_id' },
      )
      .select('*')
      .single(),
    'Assigning to the class',
  );

  return toClassAssignment(row);
}

/**
 * Takes a worker out of their class for the active year.
 *
 * Deletes the assignment rather than marking it ended: an assignment is a statement of where someone
 * teaches now, and a worker with none is simply unassigned. Their prep and Sunday attendance is
 * untouched, and past years keep their own rows.
 */
export async function unassignFromClass(client: Client, profileId: Uuid): Promise<void> {
  const schoolYearId = await requireActiveYearId(client);

  unwrap(
    await client
      .from('class_assignments')
      .delete()
      .eq('profile_id', profileId)
      .eq('school_year_id', schoolYearId)
      .select('id'),
    'Removing the assignment',
  );
}

export async function listProfileRoles(client: Client, profileId: Uuid): Promise<AppRole[]> {
  const rows = unwrap(
    await client.from('profile_roles').select('role').eq('profile_id', profileId),
    'Loading their roles',
  );

  return rows.map((row) => row.role);
}

/**
 * Grants or revokes `admin`.
 *
 * Only that role: `workforce` comes with being on the roster, and `super_admin` is not something a
 * screen should hand out. The write policy on `profile_roles` is Super Admin only, so an admin
 * cannot reach this to promote themselves.
 */
export async function setAdminRole(
  client: Client,
  profileId: Uuid,
  isAdmin: boolean,
): Promise<AppRole[]> {
  if (isAdmin) {
    unwrap(
      await client
        .from('profile_roles')
        .upsert({ profile_id: profileId, role: 'admin' }, { onConflict: 'profile_id,role' })
        .select('role'),
      'Granting the admin role',
    );
  } else {
    unwrap(
      await client
        .from('profile_roles')
        .delete()
        .eq('profile_id', profileId)
        .eq('role', 'admin')
        .select('role'),
      'Removing the admin role',
    );
  }

  return listProfileRoles(client, profileId);
}

/**
 * Everyone holding an administrative role, for the administrators screen.
 *
 * Both roles in one query. `super_admin` and `admin` are separate rows in `profile_roles`, so a
 * person holding both appears once per role — which is what the screen shows, since each is removed
 * on its own.
 */
export async function listAdministrators(client: Client): Promise<AdministratorRow[]> {
  const rows = unwrap(
    await client
      .from('profile_roles')
      .select('role, granted_at, profiles!inner(*)')
      .in('role', ['super_admin', 'admin']),
    'Loading administrators',
  );

  const superAdminCount = rows.filter((row) => row.role === 'super_admin').length;

  return rows
    .map<AdministratorRow>((row) => ({
      profile: toProfile(embedded<Row<'profiles'>>(row.profiles)),
      role: row.role,
      grantedAt: row.granted_at,
      superAdminCount,
    }))
    // Super Admins first, then by name: the more powerful role is the one worth seeing at a glance.
    .sort(
      (a, b) =>
        (a.role === 'super_admin' ? 0 : 1) - (b.role === 'super_admin' ? 0 : 1) ||
        a.profile.fullName.localeCompare(b.profile.fullName),
    );
}

/**
 * Takes an administrative role away.
 *
 * Refuses `workforce`, which is not administrative and is what makes someone a member of the school
 * at all — removing it through this door would quietly cut them off from their own class.
 *
 * The last-Super-Admin rule is enforced here as well as on the screen. A button can be worked
 * around; this cannot, and an app with no Super Admin has no way back to having one.
 */
export async function removeAdminRole(
  client: Client,
  profileId: Uuid,
  role: AppRole,
): Promise<AppRole[]> {
  if (role !== 'super_admin' && role !== 'admin') {
    throw new Error('Only an administrative role can be removed here.');
  }

  if (role === 'super_admin') {
    const supers = unwrap(
      await client.from('profile_roles').select('profile_id').eq('role', 'super_admin'),
      'Counting Super Admins',
    );

    if (supers.length <= 1) {
      throw new Error(
        'The last Super Admin cannot be removed. Make someone else a Super Admin first.',
      );
    }
  }

  unwrap(
    await client
      .from('profile_roles')
      .delete()
      .eq('profile_id', profileId)
      .eq('role', role)
      .select('role'),
    'Removing the role',
  );

  return listProfileRoles(client, profileId);
}

/** Who is assigned to a class this year, for the class's own workforce panel. */
export async function listClassWorkforce(
  client: Client,
  classId: Uuid,
): Promise<Array<{ assignment: ClassAssignment; profile: Profile }>> {
  const rows = unwrap(
    await client
      .from('class_assignments')
      .select('*, profiles!inner(*)')
      .eq('class_id', classId),
    'Loading the class workforce',
  );

  return rows
    .map((row) => ({
      assignment: toClassAssignment(embedded<Row<'class_assignments'>>(row)),
      profile: toProfile(embedded<Row<'profiles'>>(row.profiles)),
    }))
    .sort((a, b) => byName(a.profile, b.profile));
}

/**
 * All-or-nothing: a phone or email already in use rejects the whole file. Phone is the login and
 * the invitation goes to the email, so both must be unique.
 *
 * Checked before inserting rather than left to the unique constraints, so the caller learns every
 * clash at once and can name them, instead of getting one database error per attempt.
 */
export async function importWorkers(
  client: Client,
  rows: readonly CreateWorkerInput[],
): Promise<WorkerImportOutcome> {
  const empty = { created: [], duplicatePhones: [], duplicateEmails: [] };
  if (rows.length === 0) return empty;

  const phones = rows.map((row) => row.phone);
  // Compared lowercase: the database treats addresses case-sensitively, but two workers differing
  // only in capitalisation are the same person as far as an invitation is concerned.
  const emails = rows.map((row) => row.email.toLowerCase());

  const [phoneRows, emailRows] = await Promise.all([
    client.from('profiles').select('phone').in('phone', phones),
    client.from('profiles').select('email'),
  ]);

  const takenPhones = unwrap(phoneRows, 'Checking phone numbers').map((row) => row.phone);
  const takenEmails = new Set(
    unwrap(emailRows, 'Checking email addresses').map((row) => row.email.toLowerCase()),
  );

  const duplicatePhones = [
    ...new Set([
      ...takenPhones,
      ...phones.filter((phone, index) => phones.indexOf(phone) !== index),
    ]),
  ];
  const duplicateEmails = [
    ...new Set([
      ...emails.filter((email) => takenEmails.has(email)),
      ...emails.filter((email, index) => emails.indexOf(email) !== index),
    ]),
  ];

  if (duplicatePhones.length > 0 || duplicateEmails.length > 0) {
    return { created: [], duplicatePhones, duplicateEmails };
  }

  const created = unwrap(
    await client
      .from('profiles')
      .insert(
        rows.map((row) => ({
          full_name: row.fullName,
          // Trimmed to null: a blank would satisfy the column and then fail as a password, which
          // reads as the activation having broken rather than the field being empty.
          surname: row.surname?.trim() === '' ? null : (row.surname?.trim() ?? null),
          phone: row.phone,
          email: row.email,
          gender: row.gender ?? null,
          is_always_remote: row.isAlwaysRemote ?? false,
        })),
      )
      .select('*'),
    'Adding the workforce',
  );

  const expiresAt = new Date(Date.now() + INVITATION_DAYS * 86_400_000).toISOString();

  // Matched back by phone, not by position: an insert makes no promise about the order it returns
  // rows in, and pairing by index would assign people to the wrong classes.
  const idByPhone = new Map(created.map((row) => [row.phone, row.id]));
  // `classId` is optional as well as nullable, so both absences are checked. `!= null` would cover
  // them in one test, but the project requires strict equality.
  const needsAssignment = rows.some((row) => row.classId !== null && row.classId !== undefined);
  const schoolYearId = needsAssignment ? await requireActiveYearId(client) : null;

  const assignments = rows.flatMap((row) => {
    const classId = row.classId;
    if (classId === null || classId === undefined || schoolYearId === null) return [];

    const profileId = idByPhone.get(row.phone);
    if (profileId === undefined) return [];

    return [
      {
        profile_id: profileId,
        class_id: classId,
        school_year_id: schoolYearId,
        position: row.position ?? ('teacher' as const),
      },
    ];
  });

  // Everyone is workforce; those the file marked as admins also get the admin role, matched back
  // by phone like their class.
  const adminRoles = rows.flatMap((row) => {
    const profileId = idByPhone.get(row.phone);
    return row.isAdmin === true && profileId !== undefined
      ? [{ profile_id: profileId, role: 'admin' as const }]
      : [];
  });

  await Promise.all([
    client
      .from('profile_roles')
      .insert([
        ...created.map((row) => ({ profile_id: row.id, role: 'workforce' as const })),
        ...adminRoles,
      ]),
    client.from('invitations').insert(
      created.map((row) => ({
        profile_id: row.id,
        token_hash: invitationToken(row.id),
        expires_at: expiresAt,
      })),
    ),
    // Upserted for the same reason a single assignment is: one class per person per year, and a
    // file naming someone already assigned is a move rather than a conflict.
    assignments.length === 0
      ? Promise.resolve(null)
      : client
          .from('class_assignments')
          .upsert(assignments, { onConflict: 'profile_id,school_year_id' }),
  ]);

  return { created: created.map(toProfile), duplicatePhones: [], duplicateEmails: [] };
}

/**
 * A claim token derived from the profile id and a random suffix. Only the hash is stored, so the
 * link cannot be reconstructed from the database.
 */
function invitationToken(profileId: Uuid): string {
  const random = crypto.getRandomValues(new Uint8Array(16));
  const suffix = Array.from(random, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${profileId}:${suffix}`;
}

export async function listInvitations(client: Client): Promise<InvitationRow[]> {
  const rows = unwrap(
    await client.from('invitations').select('*, profiles!inner(*)'),
    'Loading invitations',
  );

  // Outstanding invitations first: those are the ones needing action.
  const rank = { pending: 0, expired: 1, revoked: 2, claimed: 3 } as const;

  return rows
    .map<InvitationRow>((row) => ({
      invitation: toInvitation(embedded<Row<'invitations'>>(row)),
      profile: toProfile(embedded<Row<'profiles'>>(row.profiles)),
    }))
    .sort(
      (a, b) =>
        rank[a.invitation.status] - rank[b.invitation.status] ||
        byName(a.profile, b.profile),
    );
}

export async function resendInvitation(
  client: Client,
  invitationId: Uuid,
): Promise<Invitation> {
  const existing = unwrapMaybe(
    await client.from('invitations').select('status').eq('id', invitationId).maybeSingle(),
    'Loading the invitation',
  );
  if (existing === null) throw new Error('That invitation could not be found.');
  if (existing.status === 'claimed') throw new Error('That account has already been claimed.');

  const row = unwrap(
    await client
      .from('invitations')
      .update({
        status: 'pending',
        expires_at: new Date(Date.now() + INVITATION_DAYS * 86_400_000).toISOString(),
      })
      .eq('id', invitationId)
      .select('*')
      .single(),
    'Resending the invitation',
  );

  return toInvitation(row);
}
