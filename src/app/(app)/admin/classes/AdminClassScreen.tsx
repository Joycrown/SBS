'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Archive, ArchiveRestore, ArrowLeft, BookOpenCheck, Pencil } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  Modal,
  Select,
  Skeleton,
  useToast,
} from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import type { ClassWithContext, ClassYearLink } from '@/lib/data/repository';
import type { SchoolYear, Uuid } from '@/lib/data/types';
import { POSITION_LABEL } from '@/lib/domain/labels';
import { loadFailureMessage, saveFailureMessage } from '@/lib/utils/errorMessage';
import { RosterScreen } from '@/app/(app)/class/students/RosterScreen';
import { ClassWorkforcePanel } from './ClassWorkforcePanel';
import { ClassYearRecord } from './ClassYearRecord';

interface Loaded {
  context: ClassWithContext;
  /** Every year this class ran, oldest first, this one among them. */
  years: ClassYearLink[];
  schoolYear: SchoolYear;
}

function classHref(classId: Uuid): `/admin/classes/${string}` {
  return `/admin/classes/${classId}`;
}

/**
 * One class, in one year, for the Super Admin.
 *
 * What the page offers follows from where the class stands. Running this year: its workforce,
 * roster, and the controls to rename, resize or archive it. Archived this year: its workforce, so
 * anyone left can be moved, and its record. A past year: the record of how it ran, read only. The
 * year picker moves along the class's own history, so a renamed class is still one class.
 */
export function AdminClassScreen({ classId }: { classId: Uuid }) {
  const repository = useMemo(() => getRepository(), []);
  const router = useRouter();
  const { notify } = useToast();

  const [state, setState] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'edit' | 'archive' | null>(null);
  const [isWorking, setWorking] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [context, years] = await Promise.all([
        repository.getClass(classId),
        repository.listClassYears(classId),
      ]);
      if (context === null) throw new Error('Class not found');

      const own = years.find((link) => link.classId === classId);
      if (own === undefined) throw new Error('That class has no school year');

      setState({ context, years, schoolYear: own.schoolYear });
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'the class'));
    }
  }, [repository, classId]);

  useEffect(() => {
    void load();
  }, [load]);

  const setArchived = useCallback(
    async (isArchived: boolean) => {
      setWorking(true);
      try {
        const result = await repository.setClassArchived(classId, isArchived);
        notify(
          'success',
          isArchived
            ? `${result.name} archived. Its records are kept.`
            : `${result.name} is running again, with this year's Sundays on its calendar`,
        );
        setDialog(null);

        // Brought back from an earlier year, it is a new row in this one: go to it.
        if (result.id === classId) await load();
        else router.push(classHref(result.id));
      } catch (error) {
        notify('error', saveFailureMessage(error, isArchived ? 'archive the class' : 'unarchive it'));
      } finally {
        setWorking(false);
      }
    },
    [repository, classId, notify, load, router],
  );

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<BookOpenCheck className="h-5 w-5" />}
          title="Could not load the class"
          description={loadError}
          action={<Button onClick={() => void load()}>Try again</Button>}
        />
      </Card>
    );
  }

  if (state === null) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const { context, years, schoolYear } = state;
  const cls = context.class;
  const isThisYear = schoolYear.status === 'active';
  const isRunning = isThisYear && !cls.isArchived;
  // Only the last year of a class can be brought back: an earlier one already continues.
  const isLatest = years[years.length - 1]?.classId === cls.id;

  return (
    <div className="space-y-3">
      <Link
        href="/admin/classes"
        className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-primary hover:bg-primary-subtle"
      >
        <ArrowLeft aria-hidden className="h-4 w-4" />
        All classes
      </Link>

      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="label-micro">{context.category.name}</p>
            <p className="truncate text-lg font-bold text-slate-900">{cls.name}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <Badge tone={isThisYear ? 'primary' : 'neutral'}>{schoolYear.label}</Badge>
              {isThisYear ? null : <Badge tone="neutral">Past year</Badge>}
              {cls.isArchived ? <Badge tone="warning">Archived</Badge> : null}
              <Badge tone="neutral">Capacity {cls.capacity}</Badge>
            </div>
          </div>

          {years.length > 1 ? (
            <Select
              aria-label="Show this class in another year"
              className="w-auto"
              value={cls.id}
              onChange={(event) => router.push(classHref(event.target.value))}
            >
              {[...years].reverse().map((link) => (
                <option key={link.classId} value={link.classId}>
                  {link.schoolYear.label}
                  {link.className === cls.name ? '' : ` · ${link.className}`}
                  {link.isArchived ? ' · archived' : ''}
                </option>
              ))}
            </Select>
          ) : null}
        </div>

        {isRunning ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setDialog('edit')}>
              <Pencil aria-hidden className="h-3.5 w-3.5" />
              Rename or resize
            </Button>
            <Button variant="danger" size="sm" onClick={() => setDialog('archive')}>
              <Archive aria-hidden className="h-3.5 w-3.5" />
              Archive
            </Button>
          </div>
        ) : null}

        {cls.isArchived ? (
          <div className="mt-3 space-y-2 rounded-xl bg-warning-subtle px-3 py-2.5">
            <p className="text-xs text-amber-800">
              {isLatest
                ? 'Archived. It keeps every record, is not carried into the next year, and nobody can be enrolled in it or assigned to it.'
                : `Archived in ${schoolYear.label}, and brought back in a later year.`}
            </p>
            {isLatest ? (
              <Button size="sm" isLoading={isWorking} onClick={() => void setArchived(false)}>
                <ArchiveRestore aria-hidden className="h-3.5 w-3.5" />
                {isThisYear ? 'Unarchive' : 'Bring it back this year'}
              </Button>
            ) : null}
          </div>
        ) : null}

        {!isThisYear ? (
          <p className="mt-3 text-xs text-slate-500">
            {schoolYear.label} has closed. This is the record of how the class ran that year.
          </p>
        ) : null}
      </Card>

      {isThisYear ? (
        <ClassWorkforcePanel classId={cls.id} className={cls.name} isArchived={cls.isArchived} />
      ) : (
        <PastWorkforce context={context} schoolYear={schoolYear} />
      )}

      {isRunning ? <RosterScreen classId={cls.id} canEditRegister /> : null}

      <ClassYearRecord classId={cls.id} schoolYear={schoolYear} showStudents={!isRunning} />

      <EditClassModal
        isOpen={dialog === 'edit'}
        context={context}
        onClose={() => setDialog(null)}
        onSave={async (input) => {
          const updated = await repository.updateClass(cls.id, input);
          notify('success', `${updated.name} saved`);
          setDialog(null);
          await load();
        }}
      />

      <Modal
        isOpen={dialog === 'archive'}
        onClose={() => setDialog(null)}
        title={`Archive ${cls.name}?`}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button
              variant="dangerSolid"
              size="sm"
              isLoading={isWorking}
              disabled={context.enrolledCount > 0}
              onClick={() => void setArchived(true)}
            >
              Archive
            </Button>
          </>
        }
      >
        {context.enrolledCount > 0 ? (
          <p className="rounded-xl bg-warning-subtle px-3 py-2 text-sm text-amber-800">
            {context.enrolledCount} {context.enrolledCount === 1 ? 'student is' : 'students are'}{' '}
            still enrolled. Move each one to another class from the roster below first: open a
            student and choose Move to another class.
          </p>
        ) : (
          <div className="space-y-2 text-sm text-slate-600">
            <p>
              Its registers and scores are kept. It stops appearing in class lists, is not carried
              into the next school year, and nobody can be enrolled in it or assigned to it. You can
              unarchive it at any time.
            </p>
            {context.assignments.length > 0 ? (
              <p className="rounded-xl bg-warning-subtle px-3 py-2 text-xs text-amber-800">
                {context.assignments.map((row) => row.profile.fullName).join(', ')}{' '}
                {context.assignments.length === 1 ? 'is' : 'are'} still assigned and will see the
                class greyed out until you move them to another class.
              </p>
            ) : null}
          </div>
        )}
      </Modal>
    </div>
  );
}

/** Who taught the class in a past year, read only. Assignments are per year, so they are kept. */
function PastWorkforce({
  context,
  schoolYear,
}: {
  context: ClassWithContext;
  schoolYear: SchoolYear;
}) {
  return (
    <Card>
      <CardHeader title="Workforce" subtitle={`Assigned in ${schoolYear.label}`} />
      {context.assignments.length === 0 ? (
        <p className="px-5 py-4 text-sm text-slate-500">Nobody was assigned.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {context.assignments.map((row) => (
            <li key={row.assignment.id} className="flex items-center justify-between gap-3 px-5 py-3">
              <span className="truncate text-sm text-slate-900">{row.profile.fullName}</span>
              <span className="shrink-0 text-xs text-slate-400">
                {POSITION_LABEL[row.assignment.position]}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function EditClassModal({
  isOpen,
  context,
  onClose,
  onSave,
}: {
  isOpen: boolean;
  context: ClassWithContext;
  onClose: () => void;
  onSave: (input: { name: string; capacity: number }) => Promise<void>;
}) {
  const [name, setName] = useState(context.class.name);
  const [capacity, setCapacity] = useState(String(context.class.capacity));
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);

  // Starts from the class as it is each time it opens, not from an abandoned edit.
  useEffect(() => {
    if (!isOpen) return;
    setName(context.class.name);
    setCapacity(String(context.class.capacity));
    setError(null);
  }, [isOpen, context.class.name, context.class.capacity]);

  async function handleSave(): Promise<void> {
    if (name.trim() === '') {
      setError('Give the class a name');
      return;
    }

    const size = Number(capacity);
    if (!Number.isInteger(size) || size <= 0) {
      setError('Capacity has to be a whole number above zero');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      await onSave({ name: name.trim(), capacity: size });
    } catch (failure) {
      // A clash names itself — "A class with that name already exists in this category".
      setError(saveFailureMessage(failure, 'save the class'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Edit ${context.class.name}`}
      description="Applies from this year on. Past years keep the name the class had then."
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button size="sm" isLoading={isSaving} onClick={() => void handleSave()}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error === null ? null : <p className="text-sm text-danger">{error}</p>}

        <Field label="Name" required hint={`Unique within ${context.category.name}`}>
          <Input name="className" value={name} onChange={(event) => setName(event.target.value)} />
        </Field>

        <Field
          label="Capacity"
          hint={`${context.enrolledCount} enrolled now. Roughly 10–15 students to a class.`}
        >
          <Input
            inputMode="numeric"
            value={capacity}
            onChange={(event) => setCapacity(event.target.value)}
          />
        </Field>
      </div>
    </Modal>
  );
}
