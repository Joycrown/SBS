'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Archive, ArchiveRestore, BookOpenCheck, Plus, Users } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Select,
  Skeleton,
  Tabs,
  useToast,
  type TabItem,
} from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import { loadFailureMessage, saveFailureMessage } from '@/lib/utils/errorMessage';
import type { ArchivedClassRow, ClassWithContext } from '@/lib/data/repository';
import type { Category, SchoolYear, Uuid } from '@/lib/data/types';
import { NewClassModal } from './NewClassModal';

interface Loaded {
  /** Years that have classes to show: the active one and every closed one. A draft has none yet. */
  years: SchoolYear[];
  year: SchoolYear;
  categories: Category[];
  classes: ClassWithContext[];
  /** Classes archived and not run since, from any year. Offered back only from the active year. */
  archived: ArchivedClassRow[];
}

function classHref(classId: Uuid): `/admin/classes/${string}` {
  return `/admin/classes/${classId}`;
}

export function ClassesScreen() {
  const repository = useMemo(() => getRepository(), []);
  const { notify } = useToast();

  const [state, setState] = useState<Loaded | null>(null);
  const [active, setActive] = useState('all');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(true);
  const [isAdding, setAdding] = useState(false);
  const [restoringId, setRestoringId] = useState<Uuid | null>(null);

  const load = useCallback(
    async (yearId?: Uuid) => {
      setBusy(true);
      setLoadError(null);

      try {
        /*
         * The year to show is nearly always known before the list of years arrives — the one picked,
         * else the active year, which is cached — so its classes load alongside the list rather than
         * after it. They are read again below only in the rare case the guess was wrong.
         */
        const active = await repository.getActiveSchoolYear();
        const guessId = yearId ?? active?.id;
        const guessIsCurrent = guessId !== undefined && guessId === active?.id;

        const [allYears, categories, guessedClasses, guessedArchived] = await Promise.all([
          repository.listSchoolYears(),
          repository.listCategories(),
          guessId === undefined
            ? Promise.resolve(null)
            : repository.listClasses(guessId, undefined, { includeArchived: !guessIsCurrent }),
          guessIsCurrent ? repository.listArchivedClasses() : Promise.resolve([]),
        ]);

        const years = allYears.filter((entry) => entry.status !== 'draft');
        const year =
          years.find((entry) => entry.id === yearId) ??
          years.find((entry) => entry.status === 'active') ??
          years[0];
        if (year === undefined) throw new Error('No active school year');

        const isCurrent = year.status === 'active';

        // A past year is shown whole, archived classes included, since it is a record. This year
        // shows the classes running, with the archived ones listed apart so they can be brought back.
        const [classes, archived] =
          guessedClasses !== null && year.id === guessId && isCurrent === guessIsCurrent
            ? ([guessedClasses, guessedArchived] as const)
            : await Promise.all([
                repository.listClasses(year.id, undefined, { includeArchived: !isCurrent }),
                isCurrent ? repository.listArchivedClasses() : Promise.resolve([]),
              ]);

        setState({ years, year, categories, classes, archived });
      } catch (error) {
        setLoadError(loadFailureMessage(error, 'classes'));
      } finally {
        setBusy(false);
      }
    },
    [repository],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const restore = useCallback(
    async (row: ArchivedClassRow) => {
      setRestoringId(row.class.id);
      try {
        const restored = await repository.setClassArchived(row.class.id, false);
        notify('success', `${restored.name} is running again, with this year's Sundays ready`);
        await load(state?.year.id);
      } catch (error) {
        notify('error', saveFailureMessage(error, 'unarchive the class'));
      } finally {
        setRestoringId(null);
      }
    },
    [repository, notify, load, state?.year.id],
  );

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<BookOpenCheck className="h-5 w-5" />}
          title="Could not load classes"
          description={loadError}
          action={<Button onClick={() => void load(state?.year.id)}>Try again</Button>}
        />
      </Card>
    );
  }

  if (state === null) {
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        {[0, 1, 2, 3].map((n) => (
          <Skeleton key={n} className="h-40 w-full" />
        ))}
      </div>
    );
  }

  const { years, year, categories, classes, archived } = state;
  const isCurrent = year.status === 'active';

  const tabs: Array<TabItem<string>> = [
    { value: 'all', label: 'All', count: classes.length },
    ...categories.map((category) => ({
      value: category.id,
      label: category.name,
      count: classes.filter((entry) => entry.class.categoryId === category.id).length,
    })),
  ];

  const visible =
    active === 'all' ? classes : classes.filter((entry) => entry.class.categoryId === active);
  const visibleArchived =
    active === 'all' ? archived : archived.filter((row) => row.category.id === active);

  return (
    <div className="space-y-3">
      {/* The tablist scrolls its own overflow, so it needs room to do that rather than being
          squeezed beside the controls — otherwise its scrollbar shows up as stray arrows. */}
      <Card className="flex flex-wrap items-center gap-2 px-2 py-1">
        <Tabs
          label="Filter by category"
          items={tabs}
          value={active}
          onChange={setActive}
          className="min-w-0 flex-1"
        />
        {years.length > 1 ? (
          <Select
            aria-label="School year"
            className="w-auto shrink-0"
            value={year.id}
            disabled={isBusy}
            onChange={(event) => void load(event.target.value)}
          >
            {years.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.label}
                {entry.status === 'active' ? ' (this year)' : ''}
              </option>
            ))}
          </Select>
        ) : null}
        {isCurrent ? (
          <Button className="shrink-0" onClick={() => setAdding(true)}>
            <Plus aria-hidden className="h-4 w-4" />
            Add class
          </Button>
        ) : null}
      </Card>

      {isCurrent ? null : (
        <p className="px-1 text-xs text-slate-500">
          {year.label} has closed. Open a class to see who was in it and their records for each
          quarter.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {visible.map((entry) => (
          <ClassCard key={entry.class.id} entry={entry} isCurrent={isCurrent} />
        ))}
      </div>

      {visible.length === 0 ? (
        <Card>
          <EmptyState
            icon={<BookOpenCheck className="h-5 w-5" />}
            title="No classes in this category"
            description={
              isCurrent
                ? 'Create a class for the active school year.'
                : `This category had no classes in ${year.label}.`
            }
            {...(isCurrent
              ? { action: <Button onClick={() => setAdding(true)}>Add class</Button> }
              : {})}
          />
        </Card>
      ) : null}

      {isCurrent && visibleArchived.length > 0 ? (
        <Card className="overflow-hidden">
          <CardHeader
            title="Archived classes"
            subtitle="Their records are kept. Unarchive one to run it again this year."
          />
          <ul className="divide-y divide-slate-100">
            {visibleArchived.map((row) => (
              <li key={row.class.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Archive aria-hidden className="h-4 w-4 shrink-0 text-slate-300" />
                  <div className="min-w-0">
                    <Link
                      href={classHref(row.class.id)}
                      className="block truncate text-sm font-semibold text-slate-900 hover:text-primary"
                    >
                      {row.class.name}
                    </Link>
                    <p className="truncate text-xs text-slate-400">
                      {row.category.name} · archived in {row.schoolYear.label}
                    </p>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  isLoading={restoringId === row.class.id}
                  disabled={restoringId !== null}
                  onClick={() => void restore(row)}
                >
                  <ArchiveRestore aria-hidden className="h-3.5 w-3.5" />
                  Unarchive
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <NewClassModal
        isOpen={isAdding}
        categories={categories}
        {...(active === 'all' ? {} : { defaultCategoryId: active })}
        onClose={() => setAdding(false)}
        onCreate={async (input) => {
          const created = await repository.createClass(input);
          notify('success', `${created.name} added, with its Sundays ready`);
          await load(year.id);
        }}
      />
    </div>
  );
}

function ClassCard({ entry, isCurrent }: { entry: ClassWithContext; isCurrent: boolean }) {
  const teachers = entry.assignments.filter((row) => row.assignment.position === 'teacher');
  const secretary = entry.assignments.find((row) => row.assignment.position === 'secretary');
  const atCapacity = entry.enrolledCount >= entry.class.capacity;

  return (
    <Card>
      <CardHeader
        title={entry.class.name}
        subtitle={entry.category.name}
        action={
          entry.class.isArchived ? (
            <Badge tone="warning">Archived</Badge>
          ) : isCurrent ? (
            <Badge tone={atCapacity ? 'warning' : 'primary'}>
              {entry.enrolledCount} of {entry.class.capacity}
            </Badge>
          ) : undefined
        }
      />
      <div className="space-y-2.5 p-4">
        <div>
          <p className="label-micro">Teachers</p>
          <p className="mt-1 text-sm text-slate-700">
            {teachers.length === 0
              ? 'Not assigned'
              : teachers.map((row) => row.profile.fullName).join(', ')}
          </p>
        </div>
        <div>
          <p className="label-micro">Secretary</p>
          <p className="mt-1 text-sm text-slate-700">
            {secretary?.profile.fullName ?? 'Not assigned'}
          </p>
        </div>

        {isCurrent && entry.assignments.length < 3 ? (
          <p className="text-xs text-amber-700">
            Needs {3 - entry.assignments.length} more workforce{' '}
            {entry.assignments.length === 2 ? 'member' : 'members'}
          </p>
        ) : null}

        <Link
          href={classHref(entry.class.id)}
          className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-primary hover:bg-primary-subtle"
        >
          <Users aria-hidden className="h-4 w-4" />
          {isCurrent ? 'Open class' : 'View records'}
        </Link>
      </div>
    </Card>
  );
}
