'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { UserPlus, Users } from 'lucide-react';
import {
  Avatar,
  Button,
  Card,
  CardHeader,
  Modal,
  SearchInput,
  Select,
  Skeleton,
  useToast,
} from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import type { ClassAssignment, ClassPosition, Profile, Uuid } from '@/lib/data/types';
import type { WorkforceRow } from '@/lib/data/repository';
import { POSITION_LABEL } from '@/lib/domain/labels';
import { loadFailureMessage, saveFailureMessage } from '@/lib/utils/errorMessage';

export interface ClassWorkforcePanelProps {
  classId: Uuid;
  className?: string;
  /**
   * Nobody may be assigned to an archived class. Those still assigned are listed so they can be
   * removed, or moved by assigning them to another class.
   */
  isArchived?: boolean;
}

interface Loaded {
  assigned: Array<{ assignment: ClassAssignment; profile: Profile }>;
  workforce: WorkforceRow[];
}

/**
 * The people teaching a class, and adding to them.
 *
 * DECISIONS.md: a class has two teachers and a secretary, and position is a label rather than a
 * permission. Someone already assigned elsewhere can be moved here, which is stated on the row
 * rather than hidden — an administrator filling a class needs to see who is available and at what
 * cost to another class.
 */
export function ClassWorkforcePanel({
  classId,
  className,
  isArchived = false,
}: ClassWorkforcePanelProps) {
  const repository = useMemo(() => getRepository(), []);
  const { notify } = useToast();

  const [state, setState] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isAdding, setAdding] = useState(false);
  const [search, setSearch] = useState('');
  const [target, setTarget] = useState<WorkforceRow | null>(null);
  const [position, setPosition] = useState<ClassPosition>('teacher');
  const [isSaving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const year = await repository.getActiveSchoolYear();
      if (year === null) throw new Error('No active school year');

      const [assigned, workforce] = await Promise.all([
        repository.listClassWorkforce(classId),
        repository.listWorkforceRows(year.id),
      ]);

      setState({ assigned, workforce });
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'the class workforce'));
    }
  }, [repository, classId]);

  useEffect(() => {
    void load();
  }, [load]);

  const assign = useCallback(async () => {
    if (target === null) return;

    setSaving(true);
    try {
      await repository.assignToClass(target.profile.id, classId, position);
      notify('success', `${target.profile.fullName} assigned${className === undefined ? '' : ` to ${className}`}`);
      setTarget(null);
      setAdding(false);
      setSearch('');
      await load();
    } catch (error) {
      notify('error', saveFailureMessage(error, 'assign that person'));
    } finally {
      setSaving(false);
    }
  }, [repository, target, classId, position, className, notify, load]);

  const unassign = useCallback(
    async (profile: Profile) => {
      setSaving(true);
      try {
        await repository.unassignFromClass(profile.id);
        notify('success', `${profile.fullName} removed from this class`);
        await load();
      } catch (error) {
        notify('error', saveFailureMessage(error, 'remove that person'));
      } finally {
        setSaving(false);
      }
    },
    [repository, notify, load],
  );

  if (loadError !== null) {
    return (
      <Card>
        <CardHeader title="Workforce" />
        <div className="p-4">
          <p className="text-sm text-slate-600">{loadError}</p>
          <Button className="mt-3" size="sm" onClick={() => void load()}>
            Try again
          </Button>
        </div>
      </Card>
    );
  }

  if (state === null) return <Skeleton className="h-40 w-full" />;

  const assignedIds = new Set(state.assigned.map((entry) => entry.profile.id));
  const term = search.trim().toLowerCase();
  const candidates = state.workforce.filter(
    (row) =>
      !assignedIds.has(row.profile.id) &&
      (term === '' || row.profile.fullName.toLowerCase().includes(term)),
  );

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Workforce"
        subtitle={
          state.assigned.length === 0
            ? isArchived
              ? 'Nobody is assigned'
              : 'Nobody assigned to this class yet'
            : `${state.assigned.length} assigned`
        }
        action={
          isArchived ? undefined : (
            <Button size="sm" variant="outline" onClick={() => setAdding((current) => !current)}>
              <UserPlus aria-hidden className="h-3.5 w-3.5" />
              Assign
            </Button>
          )
        }
      />

      {isArchived && state.assigned.length > 0 ? (
        <p className="border-t border-slate-100 bg-warning-subtle px-4 py-2.5 text-xs text-amber-800">
          This class is archived, so its screens are greyed out for the people below. Assign them to
          another class from the Workforce screen, or remove them here.
        </p>
      ) : null}

      {state.assigned.length === 0 ? null : (
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {state.assigned.map((entry) => (
            <li
              key={entry.assignment.id}
              className="flex items-center justify-between gap-3 px-4 py-3"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Avatar fullName={entry.profile.fullName} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {entry.profile.fullName}
                  </p>
                  <p className="truncate text-xs text-slate-400">
                    {POSITION_LABEL[entry.assignment.position]}
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={isSaving}
                onClick={() => void unassign(entry.profile)}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}

      {isAdding && !isArchived ? (
        <div className="space-y-3 border-t border-slate-100 p-4">
          <SearchInput value={search} onChange={setSearch} placeholder="Search workforce" />

          {candidates.length === 0 ? (
            <p className="text-sm text-slate-500">
              {state.workforce.length === assignedIds.size
                ? 'Everyone on the workforce is already assigned to this class.'
                : 'Nobody matches that name.'}
            </p>
          ) : (
            <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-100">
              {candidates.slice(0, 25).map((row) => (
                <li
                  key={row.profile.id}
                  className="flex items-center justify-between gap-3 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm text-slate-900">{row.profile.fullName}</p>
                    {/* Said plainly: assigning them here takes them off another class. */}
                    <p className="truncate text-xs text-slate-400">
                      {row.className === null
                        ? 'Not assigned this year'
                        : `Currently ${row.className}`}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setTarget(row);
                      setPosition('teacher');
                    }}
                  >
                    Choose
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {state.assigned.length === 0 && !isAdding && !isArchived ? (
        <div className="flex items-center gap-2.5 border-t border-slate-100 px-4 py-4">
          <Users aria-hidden className="h-4 w-4 shrink-0 text-slate-300" />
          <p className="text-sm text-slate-500">
            Assign a teacher and a secretary so this class can record its register.
          </p>
        </div>
      ) : null}

      <Modal
        isOpen={target !== null}
        onClose={() => setTarget(null)}
        title={target === null ? 'Assign' : `Assign ${target.profile.fullName}?`}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setTarget(null)}>
              Cancel
            </Button>
            <Button size="sm" isLoading={isSaving} onClick={() => void assign()}>
              Assign
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select
            aria-label="Position"
            value={position}
            onChange={(event) => setPosition(event.target.value as ClassPosition)}
          >
            {(['teacher', 'secretary'] as const).map((value) => (
              <option key={value} value={value}>
                {POSITION_LABEL[value]}
              </option>
            ))}
          </Select>

          {target?.className === null || target === null ? (
            <p className="text-sm text-slate-600">
              They are not assigned to a class this year.
            </p>
          ) : (
            <p className="rounded-xl bg-warning-subtle px-3 py-2 text-xs text-amber-800">
              {target.profile.fullName} currently teaches {target.className}. One class per person
              per year, so assigning them here removes them from that one.
            </p>
          )}
        </div>
      </Modal>
    </Card>
  );
}
