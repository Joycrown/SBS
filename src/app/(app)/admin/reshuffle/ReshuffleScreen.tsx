'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, RefreshCw, Shuffle, Users } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  Modal,
  Skeleton,
  Tabs,
  useToast,
} from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import { loadFailureMessage, saveFailureMessage } from '@/lib/utils/errorMessage';
import type { ReshuffleCandidateRow } from '@/lib/data/repository';
import type { Category } from '@/lib/data/types';
import { planReshuffle, planTotals, type ShufflePlan } from '@/lib/domain/reshuffle';

export function ReshuffleScreen() {
  const repository = useMemo(() => getRepository(), []);
  const { notify } = useToast();

  const [categories, setCategories] = useState<Category[] | null>(null);
  const [categoryId, setCategoryId] = useState('');
  const [candidates, setCandidates] = useState<ReshuffleCandidateRow[]>([]);
  // This year's classes in the category: the running ones receive students first, and the archived
  // ones' names are kept out of any new class the plan adds.
  const [classNames, setClassNames] = useState<string[]>([]);
  const [takenNames, setTakenNames] = useState<string[]>([]);
  const [classCount, setClassCount] = useState('4');
  const [perClass, setPerClass] = useState('13');
  const [seed, setSeed] = useState(1);
  const [plan, setPlan] = useState<ShufflePlan | null>(null);
  const [isConfirming, setConfirming] = useState(false);
  const [isCommitting, setCommitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(
    async (nextCategoryId?: string) => {
      setLoadError(null);
      try {
        const [year, categoryRows] = await Promise.all([
          repository.getActiveSchoolYear(),
          repository.listCategories(),
        ]);
        if (year === null) throw new Error('No active school year');

        const active = nextCategoryId ?? (categoryId === '' ? categoryRows[0]?.id : categoryId);
        if (active === undefined) throw new Error('No categories defined');

        const [candidateRows, classRows] = await Promise.all([
          repository.listReshuffleCandidates(active, year.id),
          repository.listClasses(year.id, active, { includeArchived: true }),
        ]);
        const running = classRows
          .filter((entry) => !entry.class.isArchived)
          .map((entry) => entry.class.name);

        setCategories(categoryRows);
        setCategoryId(active);
        setCandidates(candidateRows);
        setClassNames(running);
        setTakenNames(
          classRows.filter((entry) => entry.class.isArchived).map((entry) => entry.class.name),
        );
        // One class per class the year carried over, so the common case needs no counting.
        setClassCount(String(Math.max(1, running.length)));
        // A new intake invalidates any preview built from the old one.
        setPlan(null);
      } catch (error) {
        setLoadError(loadFailureMessage(error, 'students'));
      }
    },
    [repository, categoryId],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const commit = useCallback(async () => {
    if (plan === null || categoryId === '') return;

    setCommitting(true);
    try {
      const year = await repository.getActiveSchoolYear();
      if (year === null) throw new Error('No active school year');

      const result = await repository.commitReshuffle({
        schoolYearId: year.id,
        categoryId,
        placements: plan.classes.flatMap((proposed) =>
          proposed.students.map((student) => ({
            studentId: student.studentId,
            className: proposed.name,
          })),
        ),
      });

      notify('success', `${result.moved} students re-enrolled`);
      setPlan(null);
      await load(categoryId);
    } catch (error) {
      notify('error', saveFailureMessage(error, 'commit the reshuffle'));
    } finally {
      setCommitting(false);
    }
  }, [plan, categoryId, repository, notify, load]);

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<Shuffle className="h-5 w-5" />}
          title="Could not load the reshuffle"
          description={loadError}
          action={<Button onClick={() => void load()}>Try again</Button>}
        />
      </Card>
    );
  }

  if (categories === null) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const category = categories.find((entry) => entry.id === categoryId);
  const totals = plan === null ? null : planTotals(plan);

  function buildPreview(nextSeed = seed): void {
    if (category === undefined) return;

    setSeed(nextSeed);
    setPlan(
      planReshuffle(candidates, {
        classCount: Math.max(1, Number(classCount) || 1),
        studentsPerClass: Math.max(1, Number(perClass) || 1),
        categoryName: category.name,
        seed: nextSeed,
        classNames,
        takenNames,
      }),
    );
  }

  const requested = Math.max(1, Number(classCount) || 1);

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <p className="flex items-start gap-1.5 text-xs text-amber-700">
          <AlertTriangle aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          A reshuffle rewrites every enrolment in the category. Nothing is written until you
          confirm, and last year&apos;s assignments are kept as history.
        </p>
      </Card>

      <Card className="px-2">
        <Tabs
          label="Select category"
          items={categories.map((entry) => ({ value: entry.id, label: entry.name }))}
          value={categoryId}
          onChange={(next) => void load(next)}
        />
      </Card>

      <Card>
        <CardHeader
          title={category?.name ?? 'Category'}
          subtitle={`${candidates.length} students to place`}
          action={<Badge tone="primary">{candidates.length} enrolled</Badge>}
        />
        <div className="space-y-3 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Number of classes" required>
              <Input
                inputMode="numeric"
                value={classCount}
                onChange={(event) => {
                  setClassCount(event.target.value);
                  setPlan(null);
                }}
              />
            </Field>
            <Field label="Students per class" required>
              <Input
                inputMode="numeric"
                value={perClass}
                onChange={(event) => {
                  setPerClass(event.target.value);
                  setPlan(null);
                }}
              />
            </Field>
          </div>

          <p className="text-xs text-slate-500">
            Students are balanced on gender and last year&apos;s attendance. Landing back in the
            same class is allowed.
          </p>
          <p className="text-xs text-slate-500">
            {classNames.length === 0
              ? 'This category has no classes this year yet, so the ones you ask for are created.'
              : `They go into this year's classes first: ${classNames.join(', ')}.${
                  requested > classNames.length
                    ? ` ${requested - classNames.length} more will be added.`
                    : requested < classNames.length
                      ? ` ${classNames.slice(requested).join(', ')} will get nobody.`
                      : ''
                }`}
          </p>

          <div className="flex flex-wrap gap-2">
            <Button onClick={() => buildPreview()} disabled={candidates.length === 0}>
              <Shuffle aria-hidden className="h-4 w-4" />
              {plan === null ? 'Build preview' : 'Rebuild preview'}
            </Button>
            {plan === null ? null : (
              <Button variant="outline" onClick={() => buildPreview(seed + 1)}>
                <RefreshCw aria-hidden className="h-4 w-4" />
                Try another arrangement
              </Button>
            )}
          </div>
        </div>
      </Card>

      {plan === null || totals === null ? null : (
        <>
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="label-micro">Preview</p>
              <div className="flex flex-wrap gap-1.5">
                <Badge tone="success">{totals.placed} placed</Badge>
                {totals.unplaced > 0 ? (
                  <Badge tone="danger">{totals.unplaced} without a place</Badge>
                ) : null}
                <Badge tone="neutral">
                  {totals.smallestClass}–{totals.largestClass} per class
                </Badge>
              </div>
            </div>

            {totals.unplaced > 0 ? (
              <p className="mt-2.5 text-xs text-amber-700">
                {totals.unplaced} students do not fit in {classCount} classes of {perClass}. Raise
                either number before committing.
              </p>
            ) : (
              <p className="mt-2.5 flex items-center gap-1.5 text-xs text-success">
                <Check aria-hidden className="h-3.5 w-3.5" />
                Every student has a place.
              </p>
            )}
          </Card>

          <div className="grid gap-3 sm:grid-cols-2">
            {plan.classes.map((proposed) => (
              <Card key={proposed.index}>
                <CardHeader
                  title={proposed.name}
                  subtitle={`${proposed.students.length} students · avg attendance ${proposed.averageAttendance.toFixed(1)}`}
                  action={
                    <Badge tone="neutral">
                      {proposed.femaleCount}F / {proposed.maleCount}M
                    </Badge>
                  }
                />
                <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto">
                  {proposed.students.map((student) => (
                    <li
                      key={student.studentId}
                      className="flex items-center justify-between gap-3 px-4 py-2"
                    >
                      <p className="truncate text-sm text-slate-800">{student.fullName}</p>
                      <p className="shrink-0 text-xs text-slate-400">
                        {student.attendedCount} Sundays
                      </p>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>

          {plan.unplaced.length === 0 ? null : (
            <Card>
              <CardHeader
                title="Without a place"
                subtitle="Raise the class count or students per class"
              />
              <ul className="divide-y divide-slate-100">
                {plan.unplaced.map((student) => (
                  <li key={student.studentId} className="px-4 py-2 text-sm text-slate-700">
                    {student.fullName}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card className="p-4">
            <Button
              fullWidth
              variant="dangerSolid"
              disabled={totals.unplaced > 0}
              onClick={() => setConfirming(true)}
            >
              Commit this arrangement
            </Button>
            <p className="mt-2 text-xs text-slate-500">
              Abandoning this page changes nothing. Only committing writes new enrolments.
            </p>
          </Card>
        </>
      )}

      {candidates.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Users className="h-5 w-5" />}
            title="No students in this category"
            description="There is nothing to reshuffle yet."
          />
        </Card>
      ) : null}

      <Modal
        isOpen={isConfirming}
        onClose={() => setConfirming(false)}
        title="Commit the reshuffle?"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button
              variant="dangerSolid"
              size="sm"
              isLoading={isCommitting}
              onClick={() => {
                setConfirming(false);
                void commit();
              }}
            >
              Commit
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-sm text-slate-600">
          <p>
            {totals?.placed ?? 0} students in {category?.name} will be re-enrolled across{' '}
            {plan?.classes.length ?? 0} classes.
          </p>
          <p className="rounded-xl bg-warning-subtle px-3 py-2 text-xs text-amber-800">
            Their current enrolments end and new ones begin. Every past register and score is kept,
            and last year&apos;s class stays on each student&apos;s record.
          </p>
        </div>
      </Modal>
    </div>
  );
}
