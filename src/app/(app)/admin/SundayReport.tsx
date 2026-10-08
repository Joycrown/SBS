'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Lock } from 'lucide-react';
import { Button, Card, EmptyState, Select, Skeleton, Tabs, type TabItem } from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import type { ClassSundayActivity } from '@/lib/data/repository';
import type { DateOnly, Quarter, Uuid } from '@/lib/data/types';
import { formatDate, formatDateShort } from '@/lib/domain/calendar';
import { TODAY } from '@/lib/domain/clock';
import { turnoutPercent, type ClassTally } from '@/lib/domain/liveAttendance';
import { formatNaira } from '@/lib/domain/register';
import { MAX_SESSION_SCORE } from '@/lib/domain/scoring';
import {
  formatMinutes,
  minutesRemaining,
  OPEN_MARKING,
  OPEN_MARKING_MESSAGE,
  REGISTER_CLOSES_LABEL,
  sessionAccess,
} from '@/lib/domain/sessionAccess';
import {
  attendedCount,
  firstSundayOf,
  groupByCategory,
  sundaysToDate,
  sundayTotals,
  type SundayOption,
  type SundayTotals,
} from '@/lib/domain/sundayActivity';
import { useChurchNow } from '@/lib/hooks/useChurchNow';
import { loadFailureMessage } from '@/lib/utils/errorMessage';
import { cn } from '@/lib/utils/cn';
import { SundayHighlights } from '@/app/(app)/live/SundayHighlights';
import { SundayClassTable } from './SundayClassTable';
import { plural, studentBreakdown, visitorDetail, workforceDetail } from './sundayWording';

interface LoadedSunday {
  date: DateOnly;
  classes: ClassSundayActivity[];
}

/** Scope value for every class at once, alongside the category ids. */
const ALL = 'all';

/**
 * Everything every class recorded on one Sunday, read from the top down: whether marking is still
 * open, the school's totals, the leading classes, then each class in a table.
 *
 * Opens on the most recent Sunday and steps back through the year from there. Only Sundays that
 * have arrived are offered — a future one has nothing to show but empty registers.
 */
export function SundayReport({ schoolYearId }: { schoolYearId: Uuid }) {
  const repository = useMemo(() => getRepository(), []);
  const [quarters, setQuarters] = useState<Quarter[] | null>(null);
  const [selected, setSelected] = useState<DateOnly | null>(null);
  const [activity, setActivity] = useState<LoadedSunday | null>(null);
  const [isLoading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Stepping quickly through Sundays can leave an older request answering after a newer one, so
  // only the latest request may write its result.
  const latestRequest = useRef(0);

  const loadSunday = useCallback(
    async (date: DateOnly) => {
      const request = ++latestRequest.current;
      setLoading(true);
      setLoadError(null);

      try {
        const classes = await repository.getSundayActivity(schoolYearId, date);
        if (request === latestRequest.current) setActivity({ date, classes });
      } catch (error) {
        if (request === latestRequest.current) {
          setLoadError(loadFailureMessage(error, 'that Sunday'));
        }
      } finally {
        if (request === latestRequest.current) setLoading(false);
      }
    },
    [repository, schoolYearId],
  );

  const load = useCallback(async () => {
    setLoadError(null);

    try {
      const rows = await repository.listQuarters(schoolYearId);
      const latest = sundaysToDate(rows, TODAY).at(-1)?.date ?? null;

      setQuarters(rows);
      setSelected(latest);
      if (latest !== null) await loadSunday(latest);
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'the Sundays'));
    }
  }, [repository, schoolYearId, loadSunday]);

  useEffect(() => {
    void load();
  }, [load]);

  const options = useMemo(
    () => (quarters === null ? [] : sundaysToDate(quarters, TODAY)),
    [quarters],
  );

  function choose(date: DateOnly): void {
    setSelected(date);
    void loadSunday(date);
  }

  const index = options.findIndex((option) => option.date === selected);
  // The Sunday the figures belong to, which trails `selected` while the next one loads: the heading
  // must never name one Sunday above another's figures.
  const shown = options.find((option) => option.date === activity?.date);

  return (
    <Card id="sunday-report" className="scroll-mt-4 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-slate-900">Sunday report</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {shown === undefined
              ? 'Every class, one Sunday at a time'
              : `Sunday ${formatDate(shown.date)} · ${shown.quarter.label}, week ${shown.weekOrdinal} of ${shown.quarter.lessonCount + 1}`}
          </p>
        </div>

        {options.length > 0 && selected !== null ? (
          <div className="flex w-full items-center gap-1.5 sm:w-auto">
            <Button
              variant="outline"
              size="sm"
              className="w-9 shrink-0 px-0"
              aria-label="Previous Sunday"
              disabled={index <= 0}
              onClick={() => choose(options[index - 1]?.date ?? selected)}
            >
              <ChevronLeft aria-hidden className="h-4 w-4" />
            </Button>
            <Select
              aria-label="Choose a Sunday"
              value={selected}
              onChange={(event) => choose(event.target.value)}
              className="h-9 min-w-0 flex-1 sm:w-60 sm:flex-none"
            >
              {byQuarter(options).map((group) => (
                <optgroup key={group.quarter.id} label={group.quarter.label}>
                  {group.options.map((option) => (
                    <option key={option.date} value={option.date}>
                      Week {option.weekOrdinal} · {formatDateShort(option.date)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
            <Button
              variant="outline"
              size="sm"
              className="w-9 shrink-0 px-0"
              aria-label="Next Sunday"
              disabled={index >= options.length - 1}
              onClick={() => choose(options[index + 1]?.date ?? selected)}
            >
              <ChevronRight aria-hidden className="h-4 w-4" />
            </Button>
          </div>
        ) : null}
      </div>

      {loadError !== null ? (
        <EmptyState
          icon={<CalendarDays className="h-5 w-5" />}
          title="Could not load this Sunday"
          description={loadError}
          action={
            <Button onClick={() => void (selected === null ? load() : loadSunday(selected))}>
              Try again
            </Button>
          }
        />
      ) : quarters !== null && options.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="h-5 w-5" />}
          title="No Sundays yet"
          description={notStartedMessage(quarters)}
        />
      ) : activity === null || shown === undefined ? (
        <div className="space-y-3 p-5">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : (
        <div aria-busy={isLoading} className={cn('transition-opacity', isLoading && 'opacity-60')}>
          <SundayDetail sunday={shown} classes={activity.classes} />
        </div>
      )}
    </Card>
  );
}

function SundayDetail({
  sunday,
  classes,
}: {
  sunday: SundayOption;
  classes: ClassSundayActivity[];
}) {
  // Current, so a dashboard open across 10:15 stops calling an untaken register "not taken yet".
  const now = useChurchNow();
  const [scope, setScope] = useState<string>(ALL);

  if (classes.length === 0) {
    return (
      <EmptyState
        icon={<CalendarDays className="h-5 w-5" />}
        title="No classes this year"
        description="Add a class and its Sundays will appear here."
      />
    );
  }

  const groups = groupByCategory(classes);
  // A category with no classes on this Sunday cannot stay chosen; fall back to all of them.
  const active = groups.some((group) => group.category.id === scope) ? scope : ALL;
  const activeName = groups.find((group) => group.category.id === active)?.category.name;
  const visible = active === ALL ? classes : classes.filter((row) => row.category.id === active);

  const isOpen = sessionAccess(sunday.date, now) === 'editable';
  const tabs: Array<TabItem<string>> = [
    { value: ALL, label: 'All classes', count: classes.length },
    ...groups.map((group) => ({
      value: group.category.id,
      label: group.category.name,
      count: group.classes.length,
    })),
  ];

  return (
    <>
      {/* Whether an unmarked student is a register still in progress or one that was missed. */}
      <p
        className={cn(
          'flex items-center gap-2 border-b px-5 py-2.5 text-xs font-medium',
          OPEN_MARKING
            ? 'border-warning/20 bg-warning-subtle text-amber-700'
            : isOpen
              ? 'border-success/10 bg-success-subtle text-success'
              : 'border-slate-100 bg-slate-50 text-slate-500',
        )}
      >
        {isOpen ? (
          <span
            aria-hidden
            className={cn('h-2 w-2 shrink-0 rounded-full', OPEN_MARKING ? 'bg-warning' : 'bg-success')}
          />
        ) : (
          <Lock aria-hidden className="h-3.5 w-3.5 shrink-0" />
        )}
        {OPEN_MARKING
          ? OPEN_MARKING_MESSAGE
          : isOpen
            ? `Classes are marking now. Registers close at ${REGISTER_CLOSES_LABEL}, in ${formatMinutes(minutesRemaining(sunday.date, now))}.`
            : `Registers closed at ${REGISTER_CLOSES_LABEL}. Only a Super Admin can change them now, from the student profile.`}
      </p>

      <div className="px-3">
        <Tabs label="Show classes from" items={tabs} value={active} onChange={setScope} />
      </div>

      <Totals totals={sundayTotals(visible)} isOpen={isOpen} />

      <section className="border-b border-slate-100 px-5 py-4" aria-label="Top classes">
        <h3 className="label-micro mb-3">
          Top classes{activeName === undefined ? '' : ` in ${activeName}`}
        </h3>
        <SundayHighlights rows={visible.map(toTally)} variant="plain" />
      </section>

      <SundayClassTable classes={visible} showCategories={active === ALL} isOpen={isOpen} />
    </>
  );
}

/** Six figures in one row, each a number first and its meaning underneath. */
function Totals({ totals, isOpen }: { totals: SundayTotals; isOpen: boolean }) {
  const registersLeft = totals.registersDue - totals.registersComplete;
  const average = totals.averageScore;

  return (
    // The 1px gap over a grey background draws the dividers, whatever the column count.
    <dl className="grid grid-cols-2 gap-px border-b border-slate-100 bg-slate-100 sm:grid-cols-3 xl:grid-cols-6">
      <Total
        label="Registers"
        value={totals.registersDue === 0 ? '—' : String(totals.registersComplete)}
        of={totals.registersDue === 0 ? undefined : String(totals.registersDue)}
        caption={
          totals.registersDue === 0
            ? 'No class had students'
            : registersLeft === 0
              ? 'All complete'
              : isOpen
                ? `${plural(registersLeft, 'class', 'classes')} still marking`
                : `${plural(registersLeft, 'class', 'classes')} unfinished at ${REGISTER_CLOSES_LABEL}`
        }
        isWarning={registersLeft > 0}
      />
      <Total
        label="Attendance"
        value={String(totals.attended)}
        of={String(totals.enrolled)}
        caption={
          totals.enrolled === 0
            ? 'Nobody on the roll'
            : `${turnoutPercent(totals)}% · ${studentBreakdown(totals.late, totals.absent, totals.unmarked)}`
        }
      />
      <Total
        label="Visitors"
        value={String(totals.visitors)}
        caption={visitorDetail(totals.visitors, totals.firstVisits)}
      />
      <Total
        label="Offering"
        value={formatNaira(totals.offering)}
        caption={`From ${totals.offeringsRecorded} of ${plural(totals.sessions, 'class', 'classes')}`}
      />
      <Total
        label="Average score"
        value={average === null ? '—' : average.toFixed(1)}
        of={average === null ? undefined : String(MAX_SESSION_SCORE)}
        caption={`${plural(totals.marked, 'student', 'students')} marked`}
      />
      <Total
        label="Workforce"
        value={totals.workforce === 0 ? '—' : String(totals.workforcePresent)}
        of={totals.workforce === 0 ? undefined : String(totals.workforce)}
        caption={
          totals.workforce === 0
            ? 'None assigned'
            : workforceDetail(totals.workforceAbsent, totals.workforceUnmarked)
        }
      />
    </dl>
  );
}

function Total({
  label,
  value,
  of,
  caption,
  isWarning = false,
}: {
  label: string;
  value: string;
  /** The whole the value is out of, shown smaller beside it. */
  of?: string | undefined;
  caption: string;
  isWarning?: boolean;
}) {
  return (
    <div className="bg-white px-5 py-4">
      <dt className="label-micro">{label}</dt>
      <dd className="mt-1 flex items-baseline gap-1 tabular-nums">
        <span
          className={cn('text-xl font-bold', isWarning ? 'text-amber-700' : 'text-slate-900')}
        >
          {value}
        </span>
        {of === undefined ? null : (
          <span className="text-sm font-medium text-slate-400">/ {of}</span>
        )}
      </dd>
      <dd className="mt-0.5 text-xs leading-snug text-slate-500">{caption}</dd>
    </div>
  );
}

function byQuarter(
  options: readonly SundayOption[],
): Array<{ quarter: Quarter; options: SundayOption[] }> {
  const groups: Array<{ quarter: Quarter; options: SundayOption[] }> = [];

  for (const option of options) {
    const last = groups.at(-1);
    if (last?.quarter.id === option.quarter.id) last.options.push(option);
    else groups.push({ quarter: option.quarter, options: [option] });
  }

  return groups;
}

/** A class's Sunday in the shape the highlights judge, the same one the live page feeds them. */
function toTally(activity: ClassSundayActivity): ClassTally {
  return {
    className: activity.className,
    categoryName: activity.category.name,
    enrolled: activity.enrolled,
    attended: attendedCount(activity),
    visitors: activity.visitors.length,
  };
}

function notStartedMessage(quarters: readonly Quarter[]): string {
  const firstSunday = firstSundayOf(quarters);
  return firstSunday === null
    ? 'This year has no Sundays on its calendar yet.'
    : `The first Sunday of the year is ${formatDate(firstSunday)}.`;
}
