'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  GraduationCap,
  History,
  UserMinus,
  UserPlus,
  UserRoundPlus,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Modal,
  SearchInput,
  Select,
  Skeleton,
  useToast,
} from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import type { ClassWithContext, RosterChange, VisitorRecord } from '@/lib/data/repository';
import type { EnrollmentEndReason, Student, Uuid } from '@/lib/data/types';

const REMOVAL_REASONS: ReadonlyArray<{ value: EnrollmentEndReason; label: string }> = [
  { value: 'moved_category', label: 'Moved to another category' },
  { value: 'left_school', label: 'Left Sunday Bible School' },
  { value: 'removed', label: 'Removed by the class workforce' },
];

interface LoadedState {
  context: ClassWithContext;
  roster: Student[];
  attendedByStudent: Map<string, number>;
  visitors: VisitorRecord[];
  changes: RosterChange[];
}

export function RosterScreen({ classId }: { classId: Uuid }) {
  const repository = useMemo(() => getRepository(), []);
  const { notify } = useToast();

  const [state, setState] = useState<LoadedState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(true);
  const [removing, setRemoving] = useState<Student | null>(null);
  const [isAdding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    setLoadError(null);

    try {
      const context = await repository.getClass(classId);
      if (context === null) throw new Error('Class not found');

      const [students, changes, visitors] = await Promise.all([
        repository.listStudents({ classId }),
        repository.listRosterChanges(classId),
        repository.listClassVisitors(classId),
      ]);

      const totals = await Promise.all(
        students.rows.map(async (student) => {
          const record = await repository.getStudentTotals(student.id);
          return [student.id, record.presentCount + record.lateCount] as const;
        }),
      );

      setState({
        context,
        roster: students.rows,
        attendedByStudent: new Map(totals),
        visitors: visitors.filter((record) => record.visitor.convertedStudentId === null),
        changes,
      });
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load the roster');
    } finally {
      setBusy(false);
    }
  }, [classId, repository]);

  useEffect(() => {
    void load();
  }, [load]);

  if (isBusy && state === null) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<GraduationCap className="h-5 w-5" />}
          title="Could not load the roster"
          description={loadError}
          action={<Button onClick={() => void load()}>Try again</Button>}
        />
      </Card>
    );
  }

  if (state === null) return null;

  const atCapacity = state.roster.length >= state.context.class.capacity;

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="label-micro">{state.context.category.name}</p>
            <p className="text-lg font-bold text-slate-900">{state.context.class.name}</p>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone={atCapacity ? 'warning' : 'primary'}>
              {state.roster.length} of {state.context.class.capacity}
            </Badge>
            <Button onClick={() => setAdding(true)}>
              <UserPlus aria-hidden className="h-4 w-4" />
              Add student
            </Button>
          </div>
        </div>
        {atCapacity ? (
          <p className="mt-2.5 flex items-center gap-1.5 text-xs text-amber-700">
            <AlertTriangle aria-hidden className="h-3.5 w-3.5" />
            This class is at capacity. You can still add students.
          </p>
        ) : null}
      </Card>

      <Card>
        <CardHeader title="Students" subtitle={`${state.roster.length} enrolled`} />
        {state.roster.length === 0 ? (
          <EmptyState
            icon={<GraduationCap className="h-5 w-5" />}
            title="No students enrolled"
            description="Add students from this category to build the roster."
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {state.roster.map((student) => (
              <li key={student.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {student.fullName}
                  </p>
                  <p className="truncate text-xs text-slate-400">
                    {student.studentCode} · {state.attendedByStudent.get(student.id) ?? 0}{' '}
                    {(state.attendedByStudent.get(student.id) ?? 0) === 1 ? 'Sunday' : 'Sundays'}{' '}
                    attended
                  </p>
                </div>
                <Button
                  variant="danger"
                  onClick={() => setRemoving(student)}
                  aria-label={`Remove ${student.fullName}`}
                >
                  <UserMinus aria-hidden className="h-4 w-4" />
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Visitors"
          subtitle={
            state.visitors.length === 0
              ? 'None recorded this year'
              : `${state.visitors.length} not yet enrolled`
          }
        />
        {state.visitors.length === 0 ? (
          <EmptyState
            icon={<UserRoundPlus className="h-5 w-5" />}
            title="No visitors yet"
            description="Capture a guest from the register so their visits are tracked."
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {state.visitors.map((record) => (
              <li
                key={record.visitor.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {record.visitor.fullName}
                  </p>
                  <p className="truncate text-xs text-slate-400">
                    {record.visitor.phone ?? 'No phone'} · {record.attendedCount} of{' '}
                    {record.sessionsMarked} {record.sessionsMarked === 1 ? 'Sunday' : 'Sundays'}{' '}
                    attended
                  </p>
                </div>
                <Badge tone={record.isConvertible ? 'primary' : 'neutral'}>
                  {record.isConvertible
                    ? 'Ready to enrol'
                    : `${record.attendedCount} ${record.attendedCount === 1 ? 'visit' : 'visits'}`}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <RosterHistory changes={state.changes} />

      <RemoveStudentModal
        student={removing}
        onClose={() => setRemoving(null)}
        onConfirm={async (student, reason) => {
          await repository.removeFromClass(student.id, classId, reason);
          notify('success', `${student.fullName} removed. Past records are preserved.`);
          setRemoving(null);
          await load();
        }}
      />

      <AddStudentModal
        isOpen={isAdding}
        categoryId={state.context.category.id}
        classId={classId}
        onClose={() => setAdding(false)}
        onAdded={async (student) => {
          notify('success', `${student.fullName} added to ${state.context.class.name}`);
          setAdding(false);
          await load();
        }}
      />
    </div>
  );
}

function RosterHistory({ changes }: { changes: readonly RosterChange[] }) {
  if (changes.length === 0) return null;

  return (
    <Card>
      <CardHeader title="Roster history" subtitle="Additions and removals this year" />
      <ul className="divide-y divide-slate-100">
        {changes.slice(0, 12).map((change) => (
          <li key={change.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <History aria-hidden className="h-4 w-4 shrink-0 text-slate-300" />
              <div className="min-w-0">
                <p className="truncate text-sm text-slate-700">{change.student.fullName}</p>
                <p className="text-xs text-slate-400">{change.occurredOn}</p>
              </div>
            </div>
            <Badge tone={change.action === 'added' ? 'success' : 'danger'}>
              {change.action === 'added' ? 'Added' : 'Removed'}
            </Badge>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function RemoveStudentModal({
  student,
  onClose,
  onConfirm,
}: {
  student: Student | null;
  onClose: () => void;
  onConfirm: (student: Student, reason: EnrollmentEndReason) => Promise<void>;
}) {
  const [reason, setReason] = useState<EnrollmentEndReason>('moved_category');
  const [isSaving, setSaving] = useState(false);

  return (
    <Modal
      isOpen={student !== null}
      onClose={onClose}
      title="Remove from class"
      description="Past register entries and scores are preserved."
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="dangerSolid"
            size="sm"
            isLoading={isSaving}
            onClick={() => {
              if (student === null) return;
              setSaving(true);
              void onConfirm(student, reason).finally(() => setSaving(false));
            }}
          >
            Remove
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          {student?.fullName} will no longer appear on future registers for this class. Sundays
          already recorded keep their scores.
        </p>

        <Field label="Reason" required>
          <Select
            value={reason}
            onChange={(event) => setReason(event.target.value as EnrollmentEndReason)}
          >
            {REMOVAL_REASONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Modal>
  );
}

function AddStudentModal({
  isOpen,
  categoryId,
  classId,
  onClose,
  onAdded,
}: {
  isOpen: boolean;
  categoryId: Uuid;
  classId: Uuid;
  onClose: () => void;
  onAdded: (student: Student) => Promise<void>;
}) {
  const repository = useMemo(() => getRepository(), []);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<Student[]>([]);
  const [isSearching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    setSearching(true);

    // Category-scoped: a student can never be pulled in from another category.
    void repository
      .listStudents({ categoryId, search, limit: 25 })
      .then((page) => {
        if (cancelled) return;
        setResults(page.rows.filter((student) => student.id !== undefined));
      })
      .catch(() => {
        if (!cancelled) setError('Could not search students');
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, categoryId, search, repository]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add student" description="Same category only">
      <div className="space-y-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Search by name or code" />

        {error !== null ? <p className="text-sm text-danger">{error}</p> : null}

        {isSearching && results.length === 0 ? (
          <Skeleton className="h-24 w-full" />
        ) : results.length === 0 ? (
          <EmptyState title="No students found" description="Try a different name or code." />
        ) : (
          <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-100">
            {results.map((student) => (
              <li key={student.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm text-slate-900">{student.fullName}</p>
                  <p className="truncate text-xs text-slate-400">{student.studentCode}</p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  isLoading={addingId === student.id}
                  onClick={() => {
                    setAddingId(student.id);
                    setError(null);
                    void repository
                      .enrollStudent(student.id, classId)
                      .then(() => onAdded(student))
                      .catch((cause: unknown) =>
                        setError(
                          cause instanceof Error ? cause.message : 'Could not add that student',
                        ),
                      )
                      .finally(() => setAddingId(null));
                  }}
                >
                  Add
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
