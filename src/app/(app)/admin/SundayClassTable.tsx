'use client';

import { Fragment, useState } from 'react';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import {
  Badge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  type BadgeTone,
} from '@/components/ui';
import type { ClassSundayActivity } from '@/lib/data/repository';
import type { Category } from '@/lib/data/types';
import { ATTENDANCE_LABEL, POSITION_LABEL } from '@/lib/domain/labels';
import { turnoutPercent } from '@/lib/domain/liveAttendance';
import { formatNaira } from '@/lib/domain/register';
import {
  groupByCategory,
  registerState,
  sundayTotals,
  type RegisterState,
  type SundayTotals,
} from '@/lib/domain/sundayActivity';
import { cn } from '@/lib/utils/cn';
import { plural, studentBreakdown, workforceDetail } from './sundayWording';

/** Columns in the table, for the rows that span all of them. */
const COLUMNS = 8;

const STATE_BADGE: Record<RegisterState, { tone: BadgeTone; label: string }> = {
  complete: { tone: 'success', label: 'Complete' },
  partial: { tone: 'warning', label: 'Partly marked' },
  not_taken: { tone: 'danger', label: 'Not taken' },
  no_students: { tone: 'neutral', label: 'No students' },
  no_session: { tone: 'neutral', label: 'No register' },
};

/** The attendance bar's colours, in the order its segments are drawn. */
const SEGMENTS = [
  { label: 'On time', className: 'bg-success' },
  { label: 'Late', className: 'bg-warning' },
  { label: 'Absent', className: 'bg-danger/70' },
  { label: 'Not marked', className: 'bg-slate-200' },
] as const;

/**
 * One row per class, so classes are compared down a column instead of read one block at a time.
 * Each row opens to show the names behind its numbers.
 */
export function SundayClassTable({
  classes,
  showCategories,
  isOpen,
}: {
  classes: readonly ClassSundayActivity[];
  /** Category heading rows, for the all-classes view; a single category needs none. */
  showCategories: boolean;
  /** Whether marking is still open, so an untaken register reads as in progress, not missed. */
  isOpen: boolean;
}) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  function toggle(classId: string): void {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(classId)) next.delete(classId);
      else next.add(classId);
      return next;
    });
  }

  const groups: Array<{ category: Category | null; classes: readonly ClassSundayActivity[] }> =
    showCategories ? groupByCategory(classes) : [{ category: null, classes }];

  return (
    <section aria-label="Classes">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-3 pt-5">
        <h3 className="text-sm font-bold text-slate-900">Classes</h3>
        <ul aria-label="Attendance bar key" className="flex flex-wrap gap-x-3 gap-y-1">
          {SEGMENTS.map((segment) => (
            <li key={segment.label} className="flex items-center gap-1.5 text-xs text-slate-500">
              <span aria-hidden className={cn('h-2 w-2 rounded-full', segment.className)} />
              {segment.label}
            </li>
          ))}
        </ul>
      </div>

      <Table caption="Each class on the chosen Sunday" className="border-t border-slate-100">
        <TableHead>
          <TableRow>
            <TableHeaderCell isPinned>Class</TableHeaderCell>
            <TableHeaderCell>Register</TableHeaderCell>
            <TableHeaderCell>Attendance</TableHeaderCell>
            <TableHeaderCell className="text-right">Visitors</TableHeaderCell>
            <TableHeaderCell className="text-right">Avg score</TableHeaderCell>
            <TableHeaderCell className="text-right">Offering</TableHeaderCell>
            <TableHeaderCell>Workforce</TableHeaderCell>
            <TableHeaderCell>
              <span className="sr-only">Names</span>
            </TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {groups.map((group) => (
            <Fragment key={group.category?.id ?? 'all'}>
              {group.category === null ? null : (
                <CategoryRow name={group.category.name} classes={group.classes} />
              )}
              {group.classes.map((activity) => (
                <ClassRows
                  key={activity.classId}
                  activity={activity}
                  isOpen={isOpen}
                  isExpanded={expanded.has(activity.classId)}
                  onToggle={() => toggle(activity.classId)}
                />
              ))}
            </Fragment>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}

function CategoryRow({
  name,
  classes,
}: {
  name: string;
  classes: readonly ClassSundayActivity[];
}) {
  const subtotal = sundayTotals(classes);

  return (
    <TableRow className="bg-slate-50 hover:bg-slate-50">
      <TableCell
        isPinned
        className="bg-slate-50 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-700"
      >
        {name}
      </TableCell>
      <TableCell colSpan={COLUMNS - 1} className="whitespace-nowrap py-2.5 text-xs text-slate-500">
        {[
          plural(classes.length, 'class', 'classes'),
          `${subtotal.registersComplete} of ${subtotal.registersDue} registers complete`,
          `${subtotal.attended} of ${subtotal.enrolled} students came`,
          plural(subtotal.visitors, 'visitor', 'visitors'),
          `${formatNaira(subtotal.offering)} offering`,
        ].join(' · ')}
      </TableCell>
    </TableRow>
  );
}

function ClassRows({
  activity,
  isOpen,
  isExpanded,
  onToggle,
}: {
  activity: ClassSundayActivity;
  isOpen: boolean;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  const state = registerState(activity);
  const totals = sundayTotals([activity]);
  // A register not yet taken while marking is open is in progress rather than missed.
  const badge =
    state === 'not_taken' && isOpen
      ? { tone: 'warning' as const, label: 'Not taken yet' }
      : STATE_BADGE[state];
  // Nobody to count: the row keeps its place but says so quietly rather than in zeros.
  const isEmpty = state === 'no_students' || state === 'no_session';
  const hasNames =
    activity.lateNames.length +
      activity.absentNames.length +
      activity.unmarkedNames.length +
      activity.visitors.length +
      activity.workforce.length >
    0;

  return (
    <>
      <TableRow>
        <TableCell isPinned className="whitespace-nowrap">
          <Link
            href={`/admin/classes/${activity.classId}` as `/admin/classes/${string}`}
            className="font-semibold text-slate-900 hover:text-primary"
          >
            {activity.className}
          </Link>
        </TableCell>
        <TableCell className="whitespace-nowrap">
          <Badge tone={badge.tone}>{badge.label}</Badge>
        </TableCell>
        <TableCell className="min-w-[13rem]">
          {isEmpty ? <Dash /> : <AttendanceCell state={state} activity={activity} totals={totals} />}
        </TableCell>
        <TableCell className="whitespace-nowrap text-right tabular-nums">
          {isEmpty ? (
            <Dash />
          ) : (
            <>
              <span className="font-medium text-slate-900">{totals.visitors}</span>
              {totals.firstVisits > 0 ? (
                <span className="block text-xs text-slate-500">{totals.firstVisits} new</span>
              ) : null}
            </>
          )}
        </TableCell>
        <TableCell className="whitespace-nowrap text-right tabular-nums">
          {activity.averageScore === null ? (
            <Dash />
          ) : (
            <span className="font-medium text-slate-900">{activity.averageScore.toFixed(1)}</span>
          )}
        </TableCell>
        <TableCell className="whitespace-nowrap text-right tabular-nums">
          {isEmpty ? (
            <Dash />
          ) : activity.offeringAmount === null ? (
            <span className="text-xs font-medium text-amber-700">Not recorded</span>
          ) : (
            <span className="font-medium text-slate-900">
              {formatNaira(activity.offeringAmount)}
            </span>
          )}
        </TableCell>
        <TableCell className="whitespace-nowrap">
          {totals.workforce === 0 ? (
            <span className="text-xs font-medium text-amber-700">None assigned</span>
          ) : (
            <>
              <span className="font-medium tabular-nums text-slate-900">
                {totals.workforcePresent} of {totals.workforce}
              </span>
              <span className="block text-xs text-slate-500">
                {workforceDetail(totals.workforceAbsent, totals.workforceUnmarked)}
              </span>
            </>
          )}
        </TableCell>
        <TableCell className="w-12 py-1 text-right">
          {hasNames ? (
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={isExpanded}
              aria-label={`${isExpanded ? 'Hide' : 'Show'} names for ${activity.className}`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <ChevronDown
                aria-hidden
                className={cn('h-4 w-4 transition-transform', isExpanded && 'rotate-180')}
              />
            </button>
          ) : null}
        </TableCell>
      </TableRow>

      {isExpanded ? (
        <TableRow className="hover:bg-transparent">
          <TableCell colSpan={COLUMNS} className="bg-slate-50/70 p-0">
            {/*
              The cell spans the whole table, which is wider than a phone. Pinning the panel to the
              visible width stops its content sitting in one corner of a very wide, empty cell.
            */}
            <div className="sticky left-0 w-[calc(100vw-2rem)] px-5 py-4 md:w-auto">
              <NameDetails activity={activity} />
            </div>
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

/** Came of the roll, a bar split by how each student was marked, and the exceptions in words. */
function AttendanceCell({
  state,
  activity,
  totals,
}: {
  state: RegisterState;
  activity: ClassSundayActivity;
  totals: SundayTotals;
}) {
  // The roll can trail the marks when a student left after being marked, so the bar is drawn
  // against whichever is larger and never overflows.
  const scale = Math.max(totals.enrolled, totals.marked, 1);
  const counts = [activity.onTimeCount, totals.late, totals.absent];

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 tabular-nums">
        <span className="font-medium text-slate-900">
          {totals.attended}
          <span className="font-normal text-slate-400"> / {totals.enrolled}</span>
        </span>
        <span className="text-xs text-slate-500">
          {turnoutPercent({ enrolled: totals.enrolled, attended: totals.attended })}%
        </span>
      </div>
      <div aria-hidden className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-slate-200">
        {counts.map((count, index) =>
          count === 0 ? null : (
            <span
              key={SEGMENTS[index]?.label}
              className={SEGMENTS[index]?.className}
              style={{ width: `${(count / scale) * 100}%` }}
            />
          ),
        )}
      </div>
      <p
        className={cn(
          'mt-1 text-xs',
          totals.unmarked > 0 ? 'text-amber-700' : 'text-slate-500',
        )}
      >
        {state === 'not_taken'
          ? 'Nobody marked yet'
          : studentBreakdown(totals.late, totals.absent, totals.unmarked)}
      </p>
    </div>
  );
}

/** Who is behind each number, laid out in the same order as the bar. */
function NameDetails({ activity }: { activity: ClassSundayActivity }) {
  const groups: Array<{ label: string; items: Array<{ name: string; note?: string }> }> = [
    { label: 'Late', items: activity.lateNames.map((name) => ({ name })) },
    { label: 'Absent', items: activity.absentNames.map((name) => ({ name })) },
    { label: 'Not marked', items: activity.unmarkedNames.map((name) => ({ name })) },
    {
      label: 'Visitors',
      items: activity.visitors.map((visitor) =>
        visitor.isFirstVisit ? { name: visitor.fullName, note: 'New' } : { name: visitor.fullName },
      ),
    },
    {
      label: 'Workforce',
      items: activity.workforce.map((member) => ({
        name: member.fullName,
        note: `${POSITION_LABEL[member.position]} · ${
          member.status === null ? 'Not marked' : ATTENDANCE_LABEL[member.status]
        }`,
      })),
    },
  ];

  return (
    <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-5">
      {groups.map((group) => (
        <div key={group.label} className="min-w-0">
          <dt className="label-micro">
            {group.label} <span className="text-slate-300">· {group.items.length}</span>
          </dt>
          <dd className="mt-1.5">
            {group.items.length === 0 ? (
              <span className="text-sm text-slate-400">None</span>
            ) : (
              <ul className="space-y-1">
                {group.items.map((item, index) => (
                  <li key={`${item.name}-${index}`} className="text-sm text-slate-700">
                    {item.name}
                    {item.note === undefined ? null : (
                      <span className="block text-xs text-slate-400">{item.note}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Dash() {
  return <span className="text-slate-300">—</span>;
}