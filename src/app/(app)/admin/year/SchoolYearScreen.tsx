'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarDays, Check } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  EmptyState,
  Field,
  Input,
  Modal,
  Select,
  Skeleton,
  useToast,
} from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import { loadFailureMessage, saveFailureMessage } from '@/lib/utils/errorMessage';
import type { QuarterUsage } from '@/lib/data/repository';
import type { SchoolYear } from '@/lib/data/types';
import { addDays, formatDate, isDateOnly, nextSunday } from '@/lib/domain/calendar';
import { TODAY } from '@/lib/domain/clock';
import {
  QUARTER_EDIT_BLOCK_MESSAGE,
  judgeStartDate,
  quarterEditable,
} from '@/lib/domain/quarterEdit';
import {
  ACTIVATION_MESSAGE,
  DEFAULT_QUARTERS,
  canActivateYear,
  previewSchoolYear,
  type QuarterPlanInput,
} from '@/lib/domain/schoolYear';

/** "2026/2027" becomes "2027/2028"; anything else is left for the administrator to type. */
function nextYearLabel(label: string): string {
  const match = /^(\d{4})\/(\d{4})$/.exec(label);
  if (match?.[1] === undefined || match[2] === undefined) return '';
  return `${Number(match[1]) + 1}/${Number(match[2]) + 1}`;
}

export function SchoolYearScreen() {
  const repository = useMemo(() => getRepository(), []);
  const { notify } = useToast();

  const [years, setYears] = useState<SchoolYear[] | null>(null);
  const [activeYear, setActiveYear] = useState<SchoolYear | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [usage, setUsage] = useState<QuarterUsage[]>([]);
  const [activeLabel, setActiveLabel] = useState('');
  /** Edited counts by quarter id; absent means unchanged. */
  const [quarterCounts, setQuarterCounts] = useState<Record<string, 12 | 13>>({});
  /** The active year's first Sunday, editable to correct a year set up on the wrong date. */
  const [activeStartsOn, setActiveStartsOn] = useState('');
  const [isSavingCounts, setSavingCounts] = useState(false);
  const [isConfirmingCounts, setConfirmingCounts] = useState(false);
  /** Ticked in the confirmation to allow a rebuild that destroys recorded Sundays. */
  const [isDiscarding, setDiscarding] = useState(false);

  const [label, setLabel] = useState('');
  const [startsOn, setStartsOn] = useState('');
  const [lessonCounts, setLessonCounts] = useState<Array<12 | 13>>([13, 12, 13, 12]);
  const [freeThursdays, setFreeThursdays] = useState('5');
  const [weeklyGrants, setWeeklyGrants] = useState('2');
  const [isSaving, setSaving] = useState(false);
  const [isCreating, setCreating] = useState(false);
  const [activatingId, setActivatingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      // Cached, so the year is in hand at once and the usage need not wait behind the list of years.
      const active = await repository.getActiveSchoolYear();

      // Usage carries the quarters plus what each already holds, so one call serves both.
      const [all, quarterUsage] = await Promise.all([
        repository.listSchoolYears(),
        active === null ? Promise.resolve([]) : repository.listQuarterUsage(active.id),
      ]);

      setYears(all);
      setActiveYear(active);

      if (active === null) {
        setUsage([]);
        return;
      }

      setUsage(quarterUsage);

      setActiveLabel(active.label);
      setActiveStartsOn(active.startsOn);
      setFreeThursdays(String(active.freeThursdayAllowance));
      setWeeklyGrants(String(active.weeklyGrantAllowance));
      // Reset any pending edits: the saved counts are now the truth.
      setQuarterCounts({});

      // Default the next year to follow this one, so the common case needs no typing.
      setLabel((current) => (current === '' ? nextYearLabel(active.label) : current));
      setStartsOn((current) => (current === '' ? nextSunday(addDays(active.endsOn, 1)) : current));
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'school years'));
    }
  }, [repository]);

  useEffect(() => {
    void load();
  }, [load]);

  const plan: QuarterPlanInput[] = DEFAULT_QUARTERS.map((quarter, index) => ({
    ...quarter,
    lessonCount: lessonCounts[index] ?? quarter.lessonCount,
  }));
  // Null until a start date exists. The field is empty on first render and can be cleared again by
  // hand, and a year cannot be laid out from nothing.
  const preview = isDateOnly(startsOn) ? previewSchoolYear(startsOn, plan) : null;

  const activation = canActivateYear({
    hasActiveYear: activeYear !== null,
    quarterCount: preview?.quarters.length ?? 0,
    freeThursdayAllowance: Number(freeThursdays),
    weeklyGrantAllowance: Number(weeklyGrants),
  });

  const draft = years?.find((year) => year.status === 'draft') ?? null;

  const lessonCountsChanged = usage.some(
    (entry) =>
      quarterCounts[entry.quarter.id] !== undefined &&
      quarterCounts[entry.quarter.id] !== entry.quarter.lessonCount,
  );

  // Judged in the domain, where it is tested: a cleared field counts as changed but never usable,
  // and formatting it as a date is what crashed this screen.
  const startDate = judgeStartDate({
    entered: activeStartsOn,
    saved: activeYear?.startsOn ?? activeStartsOn,
  });
  const { changed: startDateChanged, error: startDateError, usable: startDateUsable } = startDate;

  const countsChanged = lessonCountsChanged || startDateUsable;

  /*
   * Records that would be destroyed by this change.
   *
   * Moving the first Sunday shifts every quarter, so all recorded Sundays are at risk. Changing
   * only a lesson count shifts that quarter and the ones after it, so an earlier quarter's records
   * are safe — counting them would overstate the damage and make the warning untrustworthy.
   */
  const recordsAtRisk = (() => {
    if (!countsChanged) return 0;

    const firstChangedOrdinal = startDateUsable
      ? 1
      : Math.min(
          ...usage
            .filter(
              (entry) =>
                quarterCounts[entry.quarter.id] !== undefined &&
                quarterCounts[entry.quarter.id] !== entry.quarter.lessonCount,
            )
            .map((entry) => entry.quarter.ordinal),
        );

    return usage
      .filter((entry) => entry.quarter.ordinal >= firstChangedOrdinal)
      .reduce((total, entry) => total + entry.recordedSessions, 0);
  })();

  /** Closes the confirmation and disarms the discard tick, so it cannot carry to a later change. */
  const closeCountsConfirmation = useCallback(() => {
    setConfirmingCounts(false);
    setDiscarding(false);
  }, []);

  const saveCounts = useCallback(async () => {
    if (activeYear === null) return;

    setSavingCounts(true);
    try {
      const result = await repository.setQuarterLessonCounts(
        activeYear.id,
        usage.map((entry) => ({
          quarterId: entry.quarter.id,
          lessonCount: quarterCounts[entry.quarter.id] ?? entry.quarter.lessonCount,
        })),
        startDateUsable ? activeStartsOn : undefined,
        isDiscarding,
      );

      // Discarded records are reported, not passed over. Someone who ticked that box should see
      // confirmation of what it cost.
      const discarded =
        result.recordsDiscarded === 0
          ? ''
          : `, ${result.recordsDiscarded} ${result.recordsDiscarded === 1 ? 'record' : 'records'} discarded`;

      notify(
        'success',
        result.movedQuarters === 0
          ? 'Nothing changed'
          : `${result.movedQuarters} ${result.movedQuarters === 1 ? 'quarter' : 'quarters'} updated, ${result.sundaysRebuilt} Sundays rebuilt${discarded}`,
      );
      setConfirmingCounts(false);
      setDiscarding(false);
      await load();
    } catch (error) {
      notify('error', saveFailureMessage(error, 'save the lesson counts'));
    } finally {
      setSavingCounts(false);
    }
  }, [
    activeYear,
    repository,
    usage,
    quarterCounts,
    notify,
    load,
    activeStartsOn,
    startDateUsable,
    isDiscarding,
  ]);

  const create = useCallback(async () => {
    if (!isDateOnly(startsOn)) {
      notify('error', 'Choose a start date for the year first.');
      return;
    }

    setCreating(true);
    try {
      const created = await repository.createSchoolYear({
        label: label.trim(),
        firstSunday: nextSunday(startsOn),
        lessonCounts,
        freeThursdayAllowance: Number(freeThursdays),
        weeklyGrantAllowance: Number(weeklyGrants),
      });

      notify('success', `${created.label} created as a draft`);
      await load();
    } catch (error) {
      notify('error', saveFailureMessage(error, 'create the year'));
    } finally {
      setCreating(false);
    }
  }, [repository, label, startsOn, lessonCounts, freeThursdays, weeklyGrants, notify, load]);

  const activate = useCallback(
    async (yearId: string) => {
      setActivatingId(yearId);
      try {
        const activated = await repository.activateSchoolYear(yearId);
        const carried = activated.carriedClasses;
        notify(
          'success',
          carried === 0
            ? `${activated.year.label} is now active`
            : `${activated.year.label} is now active with ${carried} ${
                carried === 1 ? 'class' : 'classes'
              } carried over. Reshuffle the students into them next.`,
        );
        await load();
      } catch (error) {
        notify('error', saveFailureMessage(error, 'activate the year'));
      } finally {
        setActivatingId(null);
      }
    },
    [repository, notify, load],
  );

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<CalendarDays className="h-5 w-5" />}
          title="Could not load school years"
          description={loadError}
          action={<Button onClick={() => void load()}>Try again</Button>}
        />
      </Card>
    );
  }

  if (years === null) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {activeYear === null ? null : (
        <Card>
          <CardHeader
            title={activeYear.label}
            subtitle={`${activeYear.startsOn} to ${activeYear.endsOn}`}
            action={<Badge tone="success">Active</Badge>}
          />
          <div className="space-y-3 p-4">
            <Field label="Name" hint="A display name only — nothing else depends on it">
              <Input value={activeLabel} onChange={(event) => setActiveLabel(event.target.value)} />
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Own online Thursdays" hint="Each worker owns this many for the year">
                <Input
                  inputMode="numeric"
                  value={freeThursdays}
                  onChange={(event) => setFreeThursdays(event.target.value)}
                />
              </Field>
              <Field label="Grants per administrator" hint="Per Thursday, never a refund">
                <Input
                  inputMode="numeric"
                  value={weeklyGrants}
                  onChange={(event) => setWeeklyGrants(event.target.value)}
                />
              </Field>
            </div>

            <Button
              isLoading={isSaving}
              onClick={() => {
                setSaving(true);
                // Name and allowances are independent writes; both are safe at any time.
                void Promise.all([
                  activeLabel.trim() === activeYear.label
                    ? Promise.resolve(null)
                    : repository.renameSchoolYear(activeYear.id, activeLabel),
                  repository.updateYearAllowances(
                    activeYear.id,
                    Number(freeThursdays),
                    Number(weeklyGrants),
                  ),
                ])
                  .then(() => {
                    notify('success', 'School year updated');
                    return load();
                  })
                  .catch((error: unknown) =>
                    notify('error', saveFailureMessage(error, 'save the school year')),
                  )
                  .finally(() => setSaving(false));
              }}
            >
              Save changes
            </Button>

            <div className="border-t border-slate-100 pt-3">
              <p className="label-micro mb-2">Calendar</p>

              {/* Sits with the quarters rather than with the name, because it is the same kind of
                  change: it rewrites every Sunday and Thursday of the year, and is refused by the
                  same rule when a quarter already holds records. */}
              <Field
                label="First Sunday of the year"
                hint={
                  startDateChanged
                    ? 'Every quarter shifts to follow this date.'
                    : 'Correcting this moves the whole calendar.'
                }
                error={startDateError ?? undefined}
                className="mb-3"
              >
                <Input
                  type="date"
                  value={activeStartsOn}
                  onChange={(event) => setActiveStartsOn(event.target.value)}
                />
              </Field>

              <p className="label-micro mb-2">Lessons per quarter</p>

              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                {usage.map((entry) => {
                  const editable = quarterEditable({
                    recordedSessions: entry.recordedSessions,
                    endsOn: entry.quarter.endsOn,
                    today: TODAY,
                  });
                  const chosen = quarterCounts[entry.quarter.id] ?? entry.quarter.lessonCount;

                  return (
                    <li
                      key={entry.quarter.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">
                          {entry.quarter.label}
                        </p>
                        <p className="text-xs text-slate-400">
                          {formatDate(entry.quarter.startsOn)} to{' '}
                          {formatDate(entry.quarter.endsOn)}
                        </p>
                      </div>

                      {editable.canEdit ? (
                        <Select
                          aria-label={`Lessons in ${entry.quarter.label}`}
                          value={String(chosen)}
                          onChange={(event) =>
                            setQuarterCounts((current) => ({
                              ...current,
                              [entry.quarter.id]: Number(event.target.value) as 12 | 13,
                            }))
                          }
                          className="w-auto"
                        >
                          <option value="12">12 + revision</option>
                          <option value="13">13 + revision</option>
                        </Select>
                      ) : (
                        <div className="text-right">
                          <Badge tone="neutral">{entry.quarter.lessonCount} + revision</Badge>
                          <p className="mt-1 max-w-xs text-xs text-slate-400">
                            {editable.block === 'has_records'
                              ? `${entry.recordedSessions} recorded ${entry.recordedSessions === 1 ? 'Sunday' : 'Sundays'} — fixed`
                              : QUARTER_EDIT_BLOCK_MESSAGE[editable.block ?? 'already_ended']}
                          </p>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>

              {countsChanged ? (
                <>
                  <p className="mt-2 rounded-xl bg-warning-subtle px-3 py-2 text-xs text-amber-800">
                    {startDateChanged
                      ? 'Moving the first Sunday shifts every quarter, and rebuilds every Sunday and Thursday of the year. Quarters holding records are left untouched, and the save is refused if any of them would have to move.'
                      : "Changing a quarter's length moves every quarter after it, and rebuilds their Sundays and Thursdays. Quarters holding records are left untouched, and the save is refused if any of them would have to move."}
                  </p>
                  <Button
                    className="mt-2"
                    variant="danger"
                    isLoading={isSavingCounts}
                    onClick={() => setConfirmingCounts(true)}
                  >
                    {startDateChanged && !lessonCountsChanged
                      ? 'Save start date'
                      : 'Save calendar changes'}
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Plan the next school year"
          subtitle="Four quarters, each with a closing revision Sunday"
        />
        <div className="space-y-3 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Label" required hint="For example 2027/2028">
              <Input
                value={label}
                placeholder="2027/2028"
                onChange={(event) => setLabel(event.target.value)}
              />
            </Field>
            <Field label="First Sunday on or after" required>
              <Input
                type="date"
                value={startsOn}
                onChange={(event) => setStartsOn(event.target.value)}
              />
            </Field>
          </div>

          <div>
            <p className="label-micro mb-2">Lessons per quarter</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {plan.map((quarter, index) => (
                <Field key={quarter.ordinal} label={`Q${quarter.ordinal}`}>
                  <Select
                    value={String(quarter.lessonCount)}
                    onChange={(event) =>
                      setLessonCounts((current) =>
                        current.map((value, position) =>
                          position === index ? (Number(event.target.value) as 12 | 13) : value,
                        ),
                      )
                    }
                  >
                    <option value="12">12 lessons</option>
                    <option value="13">13 lessons</option>
                  </Select>
                </Field>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 p-3">
            {preview === null ? (
              <>
                <p className="label-micro">Preview</p>
                <p className="mt-1.5 text-sm text-slate-500">
                  Choose a start date to lay out the quarters.
                </p>
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="label-micro">Preview</p>
                  <Badge tone="primary">{preview.totalSundays} Sundays</Badge>
                </div>
                <p className="mt-1.5 text-sm text-slate-700">
                  {formatDate(preview.startsOn)} to {formatDate(preview.endsOn)}
                </p>
                <ul className="mt-2 space-y-1">
                  {preview.quarters.map((quarter) => (
                    <li key={quarter.ordinal} className="flex justify-between gap-3 text-xs">
                      <span className="text-slate-500">{quarter.label}</span>
                      <span className="text-slate-700">
                        {formatDate(quarter.startsOn)} — {formatDate(quarter.endsOn)} ·{' '}
                        {quarter.weeks} weeks
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          {draft === null ? (
            <>
              {activation.block === 'another_active' ? null : (
                <p className="flex items-start gap-1.5 text-xs text-amber-700">
                  <AlertTriangle aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {ACTIVATION_MESSAGE[activation.block ?? 'another_active']}
                </p>
              )}

              <Button
                fullWidth
                isLoading={isCreating}
                disabled={label.trim() === '' || startsOn === ''}
                onClick={() => void create()}
              >
                Create as draft
              </Button>
              <p className="text-xs text-slate-500">
                The year is created as a draft with its full calendar. Activating it closes the
                current year, so it is a separate step.
              </p>
            </>
          ) : (
            <>
              <p className="flex items-start gap-1.5 text-xs text-success">
                <Check aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {draft.label} is ready. Activating it closes {activeYear?.label ?? 'the current year'}{' '}
                and ends every open enrolment.
              </p>
              <p className="text-xs text-slate-500">
                Every class that is not archived carries into {draft.label} with the same name and
                capacity. Teachers and secretaries do not: assign them fresh, then reshuffle the
                students into the classes.
              </p>
              <Button
                fullWidth
                variant="danger"
                isLoading={activatingId === draft.id}
                onClick={() => void activate(draft.id)}
              >
                Activate {draft.label}
              </Button>
            </>
          )}
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="All school years" subtitle={`${years.length} on record`} />
        <ul className="divide-y divide-slate-100">
          {years.map((year) => (
            <li key={year.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900">{year.label}</p>
                <p className="text-xs text-slate-400">
                  {year.startsOn} to {year.endsOn}
                </p>
              </div>
              <Badge
                tone={
                  year.status === 'active' ? 'success' : year.status === 'draft' ? 'warning' : 'neutral'
                }
              >
                {year.status}
              </Badge>
            </li>
          ))}
        </ul>
      </Card>

      <Modal
        isOpen={isConfirmingCounts}
        onClose={closeCountsConfirmation}
        title={startDateChanged ? 'Move the school year?' : 'Change the lesson counts?'}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={closeCountsConfirmation}>
              Cancel
            </Button>
            <Button
              variant="dangerSolid"
              size="sm"
              isLoading={isSavingCounts}
              // Blocked rather than allowed-then-refused: the save would fail on the server anyway,
              // and a disabled button beside the tick box says why without spending a round trip.
              disabled={recordsAtRisk > 0 && !isDiscarding}
              onClick={() => void saveCounts()}
            >
              Save and rebuild
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-sm text-slate-600">
          <ul className="space-y-1">
            {startDateUsable && activeYear !== null ? (
              <li className="text-sm font-medium text-slate-900">
                First Sunday: {formatDate(activeYear.startsOn)} → {formatDate(activeStartsOn)}
              </li>
            ) : null}
            {usage
              .filter(
                (entry) =>
                  quarterCounts[entry.quarter.id] !== undefined &&
                  quarterCounts[entry.quarter.id] !== entry.quarter.lessonCount,
              )
              .map((entry) => (
                <li key={entry.quarter.id} className="text-sm">
                  {entry.quarter.label}: {entry.quarter.lessonCount} →{' '}
                  {quarterCounts[entry.quarter.id]} lessons
                </li>
              ))}
          </ul>
          <p className="rounded-xl bg-warning-subtle px-3 py-2 text-xs text-amber-800">
            Every quarter after the earliest change shifts, and its Sundays and Thursdays are rebuilt.
            A Thursday that already has attendance keeps its date.
          </p>

          {/*
           * Records only stand in the way when a quarter holding them has to move. Asked as a
           * separate, unticked decision rather than folded into the Save button, because it is a
           * different act: rebuilding a calendar is reversible by rebuilding it again, and throwing
           * away a register is not.
           */}
          {recordsAtRisk === 0 ? null : (
            <div className="rounded-xl border border-danger/30 bg-danger-subtle p-3">
              <Checkbox
                label={`Discard ${recordsAtRisk} recorded ${recordsAtRisk === 1 ? 'Sunday' : 'Sundays'}`}
                hint="Marks, scores, offerings and visitor attendance on those Sundays are deleted. Students, visitors and enrolment are untouched. This cannot be undone."
                checked={isDiscarding}
                onChange={(event) => setDiscarding(event.target.checked)}
              />
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
