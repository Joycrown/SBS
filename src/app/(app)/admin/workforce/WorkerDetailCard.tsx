'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Gift, Mail, Pencil, Send } from 'lucide-react';
import { Badge, Button, Card, CardHeader, Checkbox, Modal, Skeleton, useToast } from '@/components/ui';
import { useSession } from '@/components/layout/SessionProvider';
import { EditNameModal, type EditNameTarget } from '../../me/account/EditNameModal';
import { getRepository } from '@/lib/data/provider';
import type { AppRole, AttendanceStatus, PrepSession } from '@/lib/data/types';
import type { WorkerDetail } from '@/lib/data/repository';
import { AssignClassControl } from './AssignClassControl';
import { TODAY } from '@/lib/domain/clock';
import { formatDate } from '@/lib/domain/calendar';
import { ATTENDANCE_LABEL, POSITION_LABEL } from '@/lib/domain/labels';
import { MARKABLE_LABEL } from '@/lib/domain/attendanceWindow';
import {
  GRANT_BLOCK_MESSAGE,
  GRANT_CUTOFF_HOUR_LAGOS,
  grantEligibility,
  isPastGrantCutoff,
} from '@/lib/domain/passRequest';
import {
  INVITATION_STATE_LABEL,
  invitationState,
  needsResend,
  type InvitationState,
} from '@/lib/domain/invitations';
import { saveFailureMessage } from '@/lib/utils/errorMessage';
import { ChangeEmailModal, type ChangeEmailTarget } from './ChangeEmailModal';
import { resendInvitation } from './resendInvitation';
import { roomRecordLabel, type AttendanceDayState } from './useAttendanceDay';

export interface WorkerDetailCardProps {
  profileId: string;
  schoolYearId: string;
  /** Shared with the marking panel, so today's session is fetched once for the screen. */
  attendance: AttendanceDayState;
  onToggleRemote: (isAlwaysRemote: boolean) => Promise<void>;
  /** Their email or invitation changed, so the roster and the invitations list need reloading. */
  onAccountChanged: () => Promise<void>;
}

/** Everything the grant action needs, all of it about the upcoming Thursday. */
interface GrantState {
  session: PrepSession;
  adminId: string;
  /** Grants this administrator has already issued for that session. */
  myGrants: number;
  allowance: number;
  workerHasPass: boolean;
}

export function WorkerDetailCard({
  profileId,
  schoolYearId,
  attendance,
  onToggleRemote,
  onAccountChanged,
}: WorkerDetailCardProps) {
  const repository = useMemo(() => getRepository(), []);
  const { notify } = useToast();
  const [detail, setDetail] = useState<WorkerDetail | null>(null);
  const [grant, setGrant] = useState<GrantState | null>(null);
  const [isSaving, setSaving] = useState(false);
  // Which mark is being saved, so only that button spins; the other is just disabled meanwhile.
  const [markingStatus, setMarkingStatus] = useState<AttendanceStatus | null>(null);
  const [isConfirming, setConfirming] = useState(false);
  const [isGranting, setGranting] = useState(false);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [isSavingRole, setSavingRole] = useState(false);
  const [isResending, setResending] = useState(false);
  const [emailTarget, setEmailTarget] = useState<ChangeEmailTarget | null>(null);
  const [nameTarget, setNameTarget] = useState<EditNameTarget | null>(null);
  const { session: viewer, rename } = useSession();

  const load = useCallback(async () => {
    const [record, year, me, held, next] = await Promise.all([
      repository.getWorkerDetail(profileId, schoolYearId),
      repository.getActiveSchoolYear(),
      repository.getSessionUser(),
      // Roles are only readable by a Super Admin, so an admin viewing this gets an empty list and
      // the toggle it gates is hidden anyway.
      repository.listProfileRoles(profileId).catch(() => [] as AppRole[]),
      // Granting concerns the *next* Thursday, which may not be today's — so it is loaded here
      // rather than taken from the shared day, alongside the rest since it needs only the year.
      // Anything missing hides the action rather than showing a dead button.
      repository.getNextPrepSession(schoolYearId, TODAY).catch(() => null),
    ]);
    setDetail(record);
    setRoles(held);

    if (next === null || year === null || me === null) {
      setGrant(null);
      return;
    }

    const [myGrants, passes] = await Promise.all([
      repository.countAdminGrants(next.id, me.profile.id),
      repository.listPassRequests(next.id),
    ]);

    setGrant({
      session: next,
      adminId: me.profile.id,
      myGrants,
      allowance: year.weeklyGrantAllowance,
      workerHasPass: passes.some((pass) => pass.profileId === profileId),
    });
  }, [repository, profileId, schoolYearId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (detail === null) return <Skeleton className="h-64 w-full" />;

  // Today's marking, from the day the screen already loaded.
  const day = attendance.day;
  const canMarkToday =
    day === null ? null : attendance.markable(profileId, detail.profile.isAlwaysRemote);

  // A session with no record is not one they attended: `record?.status !== 'absent'` would count it,
  // because `undefined !== 'absent'`.
  const prepAttended = detail.prep.filter(
    (entry) => entry.record !== null && entry.record.status !== 'absent',
  ).length;
  const sundayAttended = detail.sundays.filter((record) => record.status !== 'absent').length;

  // Which Thursdays they attended online, so the split is visible rather than implied by the
  // always-remote flag alone.
  const onlinePrep = detail.prep.filter(
    (entry) =>
      entry.record !== null &&
      entry.record.status !== 'absent' &&
      entry.session.mode !== 'physical',
  ).length;

  // Offered only where the rules allow it, and the same rules the repository and the database
  // enforce — so a visible button always works.
  const grantable =
    grant === null || detail.profile.isAlwaysRemote
      ? null
      : grantEligibility({
          grantsByThisAdmin: grant.myGrants,
          workerHasPass: grant.workerHasPass,
          workerRemaining: detail.standing.remaining,
          isPastCutoff: isPastGrantCutoff(grant.session.sessionDate),
        });

  const invitation = detail.invitation;
  const accessState = invitation === null ? null : invitationState(invitation);
  const hasSignIn = detail.profile.authUserId !== null;
  // With no invitation on record, a resend is still worth offering to someone who cannot get in.
  const canResend = accessState === null ? !hasSignIn : needsResend(accessState);
  const account: ChangeEmailTarget = {
    profileId,
    fullName: detail.profile.fullName,
    email: detail.profile.email,
    invitationId: invitation?.id ?? null,
    hasSignIn,
    canResend,
  };

  return (
    <Card>
      <CardHeader
        title={detail.profile.fullName}
        subtitle={
          detail.className === null
            ? 'No class this year'
            : `${detail.className}${
                detail.position === null ? '' : ` · ${POSITION_LABEL[detail.position]}`
              }`
        }
        action={
          detail.profile.isAlwaysRemote ? (
            <Badge tone="primary">Always remote</Badge>
          ) : (
            <Badge tone="neutral">On site</Badge>
          )
        }
      />

      <dl className="divide-y divide-slate-100 border-t border-slate-100">
        {[
          ['Phone', detail.profile.phone],
          ['Email', detail.profile.email],
          [
            // "of 4" alone invites reading 4 as the year's total. The year has 56 Thursdays; 4 have
            // happened.
            'Thursday prep attended',
            detail.prep.length === 0
              ? 'No Thursdays held yet'
              : `${prepAttended} of ${detail.prep.length} held so far${
                  onlinePrep === 0 ? '' : ` · ${onlinePrep} online`
                }`,
          ],
          [
            'Own online Thursdays used',
            detail.standing.isExempt
              ? 'Exempt — attends online every week'
              : `${detail.standing.used} of ${detail.standing.allowance}`,
          ],
          [
            'Sunday attendance',
            detail.sundaysHeld === 0
              ? 'No Sundays held yet'
              : `${sundayAttended} of ${detail.sundaysHeld} held so far`,
          ],
        ].map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="min-w-0 truncate text-sm font-medium text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>

      {/* Beside the contact details it depends on: an invitation that never arrived is usually an
          address typed wrong, and both fixes live here. */}
      <div className="border-t border-slate-100 p-4">
        <div className="flex items-center gap-2">
          <p className="label-micro">Sign-in & invitation</p>
          {accessState === null ? null : (
            <Badge tone={ACCESS_TONE[accessState]}>{INVITATION_STATE_LABEL[accessState]}</Badge>
          )}
        </div>
        <p className="mt-1.5 text-sm text-slate-600">
          {accessSummary(accessState, invitation, detail.profile.phone, hasSignIn)}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {canResend ? (
            <Button
              variant="secondary"
              size="sm"
              isLoading={isResending}
              onClick={() => {
                setResending(true);
                void resendInvitation(repository, account)
                  .then(async (outcome) => {
                    notify(outcome.tone, outcome.message);
                    await Promise.all([load(), onAccountChanged()]);
                  })
                  .catch((error: unknown) =>
                    notify('error', saveFailureMessage(error, 'resend that invitation')),
                  )
                  .finally(() => setResending(false));
              }}
            >
              <Send aria-hidden className="h-3.5 w-3.5" />
              Resend invitation
            </Button>
          ) : null}
          <Button variant="outline" size="sm" onClick={() => setEmailTarget(account)}>
            <Mail aria-hidden className="h-3.5 w-3.5" />
            Change email
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              setNameTarget({
                profileId,
                fullName: detail.profile.fullName,
                surname: detail.profile.surname,
              })
            }
          >
            <Pencil aria-hidden className="h-3.5 w-3.5" />
            Edit name
          </Button>
        </div>
      </div>

      <ChangeEmailModal
        target={emailTarget}
        onClose={() => setEmailTarget(null)}
        onSaved={async () => {
          await Promise.all([load(), onAccountChanged()]);
        }}
      />

      <EditNameModal
        target={nameTarget}
        isSelf={profileId === viewer?.profileId}
        onClose={() => setNameTarget(null)}
        onSaved={async (saved) => {
          // Their own name, edited from the roster, also has to reach the header.
          if (profileId === viewer?.profileId) rename(saved.fullName);
          // The roster lists them by name, so it is reloaded with the card.
          await Promise.all([load(), onAccountChanged()]);
        }}
      />

      <div className="border-t border-slate-100 p-4">
        <p className="label-micro mb-2">Class assignment</p>
        <AssignClassControl
          profileId={profileId}
          fullName={detail.profile.fullName}
          classId={detail.classId}
          position={detail.position}
          onChanged={load}
        />
      </div>

      <div className="border-t border-slate-100 px-4 pt-4">
        {/* Its own heading, and the role named rather than only described. Labelled solely by its
            effect, this read as another attendance setting and was missed by the person looking
            for how to make someone an administrator. */}
        <div className="mb-1 flex items-center gap-2">
          <p className="label-micro">Administrator role</p>
          {roles.includes('admin') ? <Badge tone="primary">Admin</Badge> : null}
        </div>
        <Checkbox
          label="Make an admin — can mark workforce attendance"
          hint="Gives them one screen, Workforce attendance, for marking Thursday prep and Sunday teaching. Nothing else — no students, classes or school year."
          checked={roles.includes('admin')}
          disabled={isSavingRole}
          onChange={(event) => {
            /*
             * Read now, not after the save. The box is controlled by `roles`, so React puts it back
             * to its old state as soon as this handler returns; by the time the save resolves,
             * `event.target.checked` reads the opposite of what was clicked, and the message said
             * "can no longer mark" for someone who had just been made an admin.
             */
            const makeAdmin = event.target.checked;
            setSavingRole(true);
            void repository
              .setAdminRole(profileId, makeAdmin)
              .then((next) => {
                setRoles(next);
                // From the roles the database returned, so the message says what is now true.
                notify(
                  'success',
                  next.includes('admin')
                    ? `${detail.profile.fullName} can now mark attendance`
                    : `${detail.profile.fullName} can no longer mark attendance`,
                );
              })
              .catch((error: unknown) =>
                notify('error', saveFailureMessage(error, 'change that role')),
              )
              .finally(() => setSavingRole(false));
          }}
        />
      </div>

      <div className="border-t border-slate-100 px-4">
        <Checkbox
          label="Approved to attend prep online every week"
          hint="Always-remote workers attend online every week, so they never use one of their own. Recorded attendance is unchanged."
          checked={detail.profile.isAlwaysRemote}
          disabled={isSaving}
          onChange={(event) => {
            setSaving(true);
            void onToggleRemote(event.target.checked)
              .then(load)
              .finally(() => setSaving(false));
          }}
        />
      </div>
      {day === null || canMarkToday === null ? null : (
        <div className="border-t border-slate-100 p-4">
          <p className="label-micro">
            {MARKABLE_LABEL[day.kind]} · {formatDate(day.on)}
          </p>

          {canMarkToday.onlineNote === null ? null : (
            <p className="mt-1.5 text-sm text-slate-600">{canMarkToday.onlineNote}</p>
          )}
          {canMarkToday.roomRecord === null ? null : (
            <p className="mt-1 text-xs text-slate-500">
              {roomRecordLabel(canMarkToday.roomRecord)} A mark here replaces it.
            </p>
          )}

          {canMarkToday.canMark ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {(['present', 'absent'] as const).map((status) => (
                <Button
                  key={status}
                  variant={day.status.get(profileId) === status ? 'primary' : 'outline'}
                  size="sm"
                  isLoading={markingStatus === status}
                  disabled={markingStatus !== null}
                  onClick={() => {
                    setMarkingStatus(status);
                    void attendance
                      .mark(profileId, status)
                      .then(() => {
                        notify('success', `Marked ${ATTENDANCE_LABEL[status].toLowerCase()}`);
                        // One reload, shared: the panel above reads the same day.
                        return attendance.reload();
                      })
                      .catch((error: unknown) =>
                        notify('error', saveFailureMessage(error, 'save that mark')),
                      )
                      .finally(() => setMarkingStatus(null));
                  }}
                >
                  {ATTENDANCE_LABEL[status]}
                </Button>
              ))}
            </div>
          ) : (
            <p className="mt-1.5 text-sm text-slate-600">
              {canMarkToday.reason ?? 'Not markable today.'}
            </p>
          )}
        </div>
      )}

      {grant === null || grantable === null ? null : (
        <div className="border-t border-slate-100 p-4">
          <p className="label-micro">Next Thursday · {formatDate(grant.session.sessionDate)}</p>

          {grantable.canGrant ? (
            <>
              <p className="mt-1.5 text-sm text-slate-600">
                They have used all {detail.standing.allowance} of their own online Thursdays. You can
                open this one for them.
              </p>
              <Button
                className="mt-3"
                variant="secondary"
                size="sm"
                onClick={() => setConfirming(true)}
              >
                <Gift aria-hidden className="h-3.5 w-3.5" />
                Open this Thursday for them
              </Button>
              <p className="mt-1.5 text-xs text-slate-400">
                Uses one of your {grant.allowance} for this Thursday. You have{' '}
                {grant.allowance - grant.myGrants} left.
              </p>
            </>
          ) : (
            <p className="mt-1.5 text-sm text-slate-600">
              {GRANT_BLOCK_MESSAGE[grantable.block ?? 'own_passes_left']}
            </p>
          )}
        </div>
      )}

      {detail.assignmentHistory.length > 1 ? (
        <div className="border-t border-slate-100">
          <p className="label-micro px-4 pt-3">Assignment history</p>
          <ul className="mt-1 divide-y divide-slate-100">
            {detail.assignmentHistory.map((entry) => (
              <li
                key={entry.assignment.id}
                className="flex items-center justify-between gap-3 px-4 py-2.5"
              >
                <p className="text-sm text-slate-700">{entry.className}</p>
                <p className="text-xs text-slate-400">{entry.yearLabel}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {grant === null ? null : (
        <Modal
          isOpen={isConfirming}
          onClose={() => setConfirming(false)}
          title="Open this Thursday for them?"
          footer={
            <>
              <Button variant="outline" size="sm" onClick={() => setConfirming(false)}>
                Cancel
              </Button>
              <Button
                size="sm"
                isLoading={isGranting}
                onClick={() => {
                  setGranting(true);
                  void repository
                    .grantExtraPass(grant.session.id, profileId, grant.adminId)
                    .then(() => {
                      notify('success', `${detail.profile.fullName} can attend online this Thursday`);
                      setConfirming(false);
                      return load();
                    })
                    .catch((error: unknown) =>
                      notify('error', saveFailureMessage(error, 'open that Thursday')),
                    )
                    .finally(() => setGranting(false));
                }}
              >
                Open it for them
              </Button>
            </>
          }
        >
          <div className="space-y-2 text-sm text-slate-600">
            <p>
              {detail.profile.fullName} will be sent the link for{' '}
              {formatDate(grant.session.sessionDate)}.
            </p>
            <p className="rounded-xl bg-warning-subtle px-3 py-2 text-xs text-amber-800">
              This does not give them one of their own back. It uses one of your {grant.allowance}{' '}
              for this Thursday, leaving {Math.max(0, grant.allowance - grant.myGrants - 1)}. Grants
              close at {GRANT_CUTOFF_HOUR_LAGOS}:00 on the day.
            </p>
          </div>
        </Modal>
      )}
    </Card>
  );
}

const ACCESS_TONE: Record<InvitationState, 'success' | 'warning' | 'danger' | 'neutral'> = {
  signed_in: 'success',
  pending: 'warning',
  expired: 'danger',
  revoked: 'neutral',
};

/** Where they stand, in one sentence, and what a resend will do for them. */
function accessSummary(
  state: InvitationState | null,
  invitation: WorkerDetail['invitation'],
  phone: string,
  hasSignIn: boolean,
): string {
  const onDate = (iso: string): string => formatDate(iso.slice(0, 10));
  const noSignIn = hasSignIn
    ? ''
    : ' Resending also gives them a sign-in, with their surname as the password.';

  if (state === 'signed_in') {
    return `Signed in${
      invitation?.claimedAt === null || invitation?.claimedAt === undefined
        ? ''
        : ` first on ${onDate(invitation.claimedAt)}`
    }. They sign in with ${phone}.`;
  }
  if (state === 'expired' && invitation !== null) {
    return `Their invitation expired on ${onDate(invitation.expiresAt)} and they have not signed in yet.${noSignIn}`;
  }
  if (state === 'pending' && invitation !== null) {
    return `Invited, but they have not signed in yet. The invitation expires on ${onDate(invitation.expiresAt)}.${noSignIn}`;
  }
  if (state === 'revoked') return 'Their invitation was withdrawn.';

  return hasSignIn
    ? `No invitation on record. They sign in with ${phone}.`
    : `No invitation on record and no sign-in yet.${noSignIn}`;
}
