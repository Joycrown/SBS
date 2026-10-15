'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Mic, ShieldCheck, Upload, UserPlus, Users } from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  SearchInput,
  Skeleton,
  useToast,
} from '@/components/ui';
import { useSession } from '@/components/layout/SessionProvider';
import { getRepository } from '@/lib/data/provider';
import { describeSendGap, sendInvitations } from '@/lib/email/client';
import { activateWorkers } from '@/lib/auth/activate';
import { surnamePassword } from '@/lib/domain/credentials';
import { loadFailureMessage, saveFailureMessage } from '@/lib/utils/errorMessage';
import type { InvitationRow, WorkforceRow } from '@/lib/data/repository';
import { cn } from '@/lib/utils/cn';
import { AttendanceMarking } from './AttendanceMarking';
import { ChangeEmailModal, targetForInvitation, type ChangeEmailTarget } from './ChangeEmailModal';
import { InvitationList } from './InvitationList';
import { NewWorkerModal } from './NewWorkerModal';
import { resendInvitation, resendInvitations } from './resendInvitation';
import { useAttendanceDay } from './useAttendanceDay';
import { WorkerDetailCard } from './WorkerDetailCard';

export function WorkforceScreen() {
  const repository = useMemo(() => getRepository(), []);
  const { session } = useSession();
  const { notify } = useToast();

  const [rows, setRows] = useState<WorkforceRow[] | null>(null);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** Ticked for a bulk mark, kept separate from the one opened for its record. */
  const [tickedIds, setTickedIds] = useState<string[]>([]);
  const [isAdding, setAdding] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [emailTarget, setEmailTarget] = useState<ChangeEmailTarget | null>(null);

  /*
   * The year comes from the shell rather than being fetched and then held in state.
   *
   * Holding it in state made this screen three round trips deep: the year had to arrive before
   * `schoolYearId` was set, and only then could `useAttendanceDay` start its own reads. Taking it
   * from the session means the roster and the day's attendance are both requested on first render,
   * in parallel.
   */
  const schoolYearId = session?.schoolYearId ?? '';

  // Today's session, records and online list, loaded once for the panel and every worker card.
  // Called before the early returns below, as hooks must be.
  const attendance = useAttendanceDay(schoolYearId);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      if (schoolYearId === '') throw new Error('No active school year');

      // Invitations alongside the roster. A failure there costs only the list below, never the
      // roster itself.
      const [roster, invited] = await Promise.all([
        repository.listWorkforceRows(schoolYearId),
        repository.listInvitations().catch(() => [] as InvitationRow[]),
      ]);
      setRows(roster);
      setInvitations(invited);
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'the workforce'));
    }
  }, [repository, schoolYearId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="Could not load the workforce"
          description={loadError}
          action={<Button onClick={() => void load()}>Try again</Button>}
        />
      </Card>
    );
  }

  if (rows === null) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  const term = search.trim().toLowerCase();
  const visible =
    term === ''
      ? rows
      : rows.filter((row) => row.profile.fullName.toLowerCase().includes(term));

  const selected = visible.find((row) => row.profile.id === selectedId) ?? null;

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search workforce by name"
            className="flex-1"
          />
          <div className="flex items-center gap-2">
            <Button onClick={() => setAdding(true)}>
              <UserPlus aria-hidden className="h-4 w-4" />
              Add person
            </Button>
            <Link
              href="/admin/workforce/import"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <Upload aria-hidden className="h-4 w-4" />
              Import CSV
            </Link>
          </div>
        </div>
      </Card>

      <AttendanceMarking
        workforce={rows}
        selectedIds={tickedIds}
        attendance={attendance}
        onMarked={async () => {
          setTickedIds([]);
          // The roster's own counts change too, so both refresh — but the day is fetched once.
          await Promise.all([attendance.reload(), load()]);
        }}
      />

      {selected === null ? null : (
        <WorkerDetailCard
          profileId={selected.profile.id}
          schoolYearId={schoolYearId}
          attendance={attendance}
          onToggleRemote={async (isAlwaysRemote) => {
            await repository.setAlwaysRemote(selected.profile.id, isAlwaysRemote);
            await load();
          }}
          onAccountChanged={load}
        />
      )}

      <Card className="overflow-hidden">
        <CardHeader
          title="Workforce"
          subtitle={
            term === ''
              ? `${rows.length} ${rows.length === 1 ? 'person' : 'people'} · select one for their record`
              : `${visible.length} of ${rows.length} match`
          }
        />
        {visible.length === 0 ? (
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="No workforce match"
            description="Try a different name."
          />
        ) : (
          <ul>
            {visible.map((row) => {
              const isSelected = row.profile.id === selectedId;
              // Counts, not a percentage: "0%" reads as a poor record when it may only mean the
              // year has just begun.
              const prep =
                row.prepSessionCount === 0
                  ? 'no Thursdays yet'
                  : `prep ${row.prepAttendedCount}/${row.prepSessionCount}`;

              return (
                <li
                  key={row.profile.id}
                  className={cn(
                    'flex items-center border-b border-slate-100 last:border-b-0',
                    isSelected ? 'bg-primary-subtle' : 'hover:bg-slate-50',
                  )}
                >
                  {/* Outside the button, or ticking a worker would also open their record. */}
                  <label className="flex cursor-pointer items-center self-stretch pl-4 pr-1">
                    <input
                      type="checkbox"
                      aria-label={`Select ${row.profile.fullName}`}
                      checked={tickedIds.includes(row.profile.id)}
                      onChange={(event) => {
                        // Read before the update runs: React may call it after resetting the box.
                        const isTicked = event.target.checked;
                        setTickedIds((current) =>
                          isTicked
                            ? [...current, row.profile.id]
                            : current.filter((id) => id !== row.profile.id),
                        );
                      }}
                      className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-2 focus:ring-primary/40"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setSelectedId(isSelected ? null : row.profile.id)}
                    aria-expanded={isSelected}
                    className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-2 pr-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40"
                  >
                    <Avatar fullName={row.profile.fullName} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-slate-900">
                          {row.profile.fullName}
                        </span>
                        {row.profile.isAlwaysRemote ? (
                          <Mic aria-hidden className="h-3.5 w-3.5 shrink-0 text-primary" />
                        ) : null}
                        {/* Who can mark attendance, visible without opening every card. */}
                        {row.isAdmin ? (
                          <ShieldCheck
                            aria-label="Admin"
                            className="h-3.5 w-3.5 shrink-0 text-primary"
                          />
                        ) : null}
                      </span>
                      <span className="block truncate text-xs text-slate-400">
                        {row.className ?? 'No class this year'} · {prep}
                      </span>
                    </span>
                    <span className="shrink-0">
                      {row.standing.isExempt ? (
                        <Badge tone="primary">Remote</Badge>
                      ) : (
                        // Passes used, matching the detail card. Showing what remains in one place
                        // and what is spent in the other invites misreading one for the other.
                        <Badge tone={row.standing.remaining === 0 ? 'danger' : 'neutral'}>
                          {row.standing.used}/{row.standing.allowance} passes used
                        </Badge>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* Below the roster: it is follow-up work for the people who have not got in yet, not the
          first thing anyone opens this screen for. */}
      <InvitationList
        rows={invitations}
        onChangeEmail={(row) => setEmailTarget(targetForInvitation(row))}
        onResendAll={async (outstanding) => {
          try {
            const outcome = await resendInvitations(
              repository,
              outstanding.map(targetForInvitation),
            );
            notify(outcome.tone, outcome.message);
            await load();
          } catch (error) {
            notify('error', saveFailureMessage(error, 'resend those invitations'));
          }
        }}
        onResend={async (row) => {
          try {
            const outcome = await resendInvitation(repository, targetForInvitation(row));
            notify(outcome.tone, outcome.message);
            await load();
          } catch (error) {
            notify('error', saveFailureMessage(error, 'resend that invitation'));
          }
        }}
      />

      <ChangeEmailModal
        target={emailTarget}
        onClose={() => setEmailTarget(null)}
        onSaved={load}
      />

      <NewWorkerModal
        isOpen={isAdding}
        onClose={() => setAdding(false)}
        onCreate={async (input) => {
          const outcome = await repository.importWorkers([input]);

          // Named individually: "already in use" without saying which field leaves the person
          // guessing which of the two to change.
          if (outcome.duplicatePhones.length > 0) {
            return 'That phone number already belongs to someone on the workforce.';
          }
          if (outcome.duplicateEmails.length > 0) {
            return 'That email address already belongs to someone on the workforce.';
          }

          const ids = outcome.created.map((profile) => profile.id);

          // A sign-in first, so the worker can be told their password on the spot, then the letter
          // as a second route in. Both run regardless of the other's outcome.
          const [activation, sendResult] = await Promise.all([
            activateWorkers(ids),
            sendInvitations(ids),
          ]);

          const gap = describeSendGap(sendResult);
          const password = surnamePassword(input.surname);
          const added = `${input.fullName} added${input.isAdmin === true ? ' as an admin' : ''}.`;

          // They are on the workforce either way. The password is stated in the toast because it is
          // the one thing the administrator has to pass on verbally.
          notify(
            'success',
            activation.activated > 0 && password !== null
              ? `${added} Their password is "${password}" — tell them to change it after signing in.`
              : gap === null
                ? `${added} Their invitation is on its way.`
                : `${added} ${gap}`,
          );
          await load();
          return null;
        }}
      />
    </div>
  );
}
