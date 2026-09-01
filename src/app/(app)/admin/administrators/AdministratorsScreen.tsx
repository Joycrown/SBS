'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ShieldCheck, ShieldOff } from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Modal,
  Skeleton,
  useToast,
} from '@/components/ui';
import { useSession } from '@/components/layout/SessionProvider';
import { getRepository } from '@/lib/data/provider';
import type { AdministratorRow } from '@/lib/data/repository';
import {
  REMOVAL_BLOCK_MESSAGE,
  removalEligibility,
  ROLE_LABEL,
  ROLE_SUMMARY,
} from '@/lib/domain/administrators';
import { loadFailureMessage, saveFailureMessage } from '@/lib/utils/errorMessage';

/**
 * Who administers the school, and a way to stop them.
 *
 * Granting is elsewhere by design: `admin` is a tick on a worker's own record, where the person is
 * already in front of you, and `super_admin` has no screen at all. This is the one place the whole
 * set is visible, which is what makes it the right place to take a role away.
 */
export function AdministratorsScreen() {
  const repository = useMemo(() => getRepository(), []);
  const { notify } = useToast();
  const { session } = useSession();

  const [rows, setRows] = useState<AdministratorRow[] | null>(null);
  const [confirming, setConfirming] = useState<AdministratorRow | null>(null);
  const [isRemoving, setRemoving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setRows(await repository.listAdministrators());
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'administrators'));
    }
  }, [repository]);

  useEffect(() => {
    void load();
  }, [load]);

  async function remove(row: AdministratorRow): Promise<void> {
    setRemoving(true);
    try {
      await repository.removeAdminRole(row.profile.id, row.role);
      notify(
        'success',
        `${row.profile.fullName} is no longer ${ROLE_LABEL[row.role] ?? 'an administrator'}`,
      );
      setConfirming(null);
      await load();
    } catch (error) {
      notify('error', saveFailureMessage(error, 'remove that role'));
    } finally {
      setRemoving(false);
    }
  }

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<ShieldCheck className="h-5 w-5" />}
          title="Could not load administrators"
          description={loadError}
          action={<Button onClick={() => void load()}>Try again</Button>}
        />
      </Card>
    );
  }

  if (rows === null) {
    return <Skeleton className="h-72 w-full" />;
  }

  const superAdmins = rows.filter((row) => row.role === 'super_admin').length;

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <p className="text-sm text-slate-600">
          {superAdmins === 1
            ? 'One Super Admin, who can do everything.'
            : `${superAdmins} Super Admins, each able to do everything.`}{' '}
          An attendance admin can only mark workforce attendance.
        </p>
        {/* Where each role comes from, since neither is granted on this screen. */}
        <p className="mt-2 text-xs text-slate-500">
          Make someone an attendance admin from their record on the Workforce screen. Super Admin is
          granted at the database, deliberately — so it cannot be handed out by accident.
        </p>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader
          title="Administrators"
          subtitle={`${rows.length} ${rows.length === 1 ? 'role' : 'roles'} held`}
        />

        {rows.length === 0 ? (
          <EmptyState
            icon={<ShieldOff className="h-5 w-5" />}
            title="Nobody administers the school"
            description="That should not be possible — a Super Admin is needed to reach this screen."
          />
        ) : (
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {rows.map((row) => {
              const eligibility = removalEligibility({
                role: row.role,
                superAdminCount: row.superAdminCount,
              });
              const isSelf = row.profile.id === session?.profileId;

              return (
                <li key={`${row.profile.id}-${row.role}`} className="px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar fullName={row.profile.fullName} size="sm" />
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-slate-900">
                          {row.profile.fullName}
                          {/* Marked, so nobody removes their own role thinking it is someone
                              else's — the rows are otherwise identical at a glance. */}
                          {isSelf ? <Badge tone="neutral">You</Badge> : null}
                        </p>
                        <p className="truncate text-xs text-slate-500">{row.profile.email}</p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <Badge tone={row.role === 'super_admin' ? 'primary' : 'neutral'}>
                        {ROLE_LABEL[row.role] ?? row.role}
                      </Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!eligibility.canRemove}
                        onClick={() => setConfirming(row)}
                      >
                        Remove
                      </Button>
                    </div>
                  </div>

                  {/* What the role permits, and why it cannot be removed when it cannot. */}
                  <p className="mt-1.5 text-xs text-slate-500 sm:pl-11">
                    {eligibility.canRemove
                      ? (ROLE_SUMMARY[row.role] ?? '')
                      : (REMOVAL_BLOCK_MESSAGE[eligibility.block ?? 'not_an_administrator'] ?? '')}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Modal
        isOpen={confirming !== null}
        onClose={() => setConfirming(null)}
        title={`Remove ${ROLE_LABEL[confirming?.role ?? 'admin'] ?? 'role'}?`}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setConfirming(null)}>
              Cancel
            </Button>
            <Button
              variant="dangerSolid"
              size="sm"
              isLoading={isRemoving}
              onClick={() => {
                if (confirming !== null) void remove(confirming);
              }}
            >
              Remove
            </Button>
          </>
        }
      >
        {confirming === null ? null : (
          <div className="space-y-2 text-sm text-slate-600">
            <p>
              <strong>{confirming.profile.fullName}</strong> will no longer be{' '}
              {ROLE_LABEL[confirming.role] ?? 'an administrator'}.
            </p>
            {/* Their place in the school is untouched, which is the thing worth saying: this is not
                a way to remove someone from the workforce. */}
            <p className="text-xs text-slate-500">
              They stay on the workforce and keep their class, their attendance and their prep
              record. Only what they may administer changes.
            </p>
            {confirming.profile.id === session?.profileId ? (
              <p className="rounded-xl bg-warning-subtle px-3 py-2 text-xs text-amber-800">
                This is your own role. You will lose access to these screens as soon as it is
                removed, and another Super Admin would have to give it back.
              </p>
            ) : null}
          </div>
        )}
      </Modal>
    </div>
  );
}
