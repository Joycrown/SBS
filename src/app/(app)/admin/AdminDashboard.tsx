'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ClipboardCheck,
  ClipboardList,
  Coins,
  Mic,
  Ticket,
  UserRoundPlus,
  Users,
} from 'lucide-react';
import { useSession } from '@/components/layout/SessionProvider';
import { Card, EmptyState, Skeleton } from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import { loadFailureMessage } from '@/lib/utils/errorMessage';
import type { AdminOverview } from '@/lib/data/repository';
import { formatDate } from '@/lib/domain/calendar';
import { TODAY } from '@/lib/domain/clock';
import { formatNaira } from '@/lib/domain/register';
import { cn } from '@/lib/utils/cn';
import { SundayReport } from './SundayReport';

/** How many outstanding classes a tile names before summarising the rest. */
const NAMED_OUTSTANDING = 3;

/**
 * The Super Admin's landing screen, in three layers: where the year stands, six figures that say
 * whether anything needs attention, and the Sunday report for what happened in each class.
 */
export function AdminDashboard() {
  const repository = useMemo(() => getRepository(), []);
  const { session } = useSession();
  /*
   * The Sunday report's year, from the shell rather than from the overview.
   *
   * It used to wait for the overview to arrive and take the year from there, so the report could not
   * ask for anything until the overview had finished — two loads one after the other on the first
   * screen anyone opens. The shell already holds the same active year, so both now load at once.
   */
  const schoolYearId = session?.schoolYearId ?? null;
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const result = await repository.getAdminOverview(TODAY);
      if (result === null) throw new Error('No active school year. Set one up to begin.');
      setOverview(result);
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'the dashboard'));
    }
  }, [repository]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<ClipboardList className="h-5 w-5" />}
          title="Nothing to show yet"
          description={loadError}
          action={
            <Link
              href="/admin/year"
              className="inline-flex min-h-11 items-center rounded-xl bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-light"
            >
              Set up the school year
            </Link>
          }
        />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {overview === null ? (
        <>
          <Skeleton className="h-20 w-full" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <Skeleton key={n} className="h-32 w-full" />
            ))}
          </div>
        </>
      ) : (
        <Overview overview={overview} />
      )}

      {schoolYearId === null ? null : <SundayReport schoolYearId={schoolYearId} />}
    </div>
  );
}

/** The year strip and the six figures beneath it. */
function Overview({ overview }: { overview: AdminOverview }) {
  const totalStudents = overview.enrolmentByCategory.reduce(
    (sum, entry) => sum + entry.students,
    0,
  );
  const outstanding = overview.outstandingClasses;
  const unnamed = outstanding.length - NAMED_OUTSTANDING;

  return (
    <>
      <YearStrip overview={overview} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Tile
          icon={<Users className="h-4 w-4" />}
          label="Students enrolled"
          value={String(totalStudents)}
          caption={overview.enrolmentByCategory
            .map((entry) => `${entry.category.name} ${entry.students}`)
            .join(' · ')}
        />
        <Tile
          icon={<ClipboardCheck className="h-4 w-4" />}
          label="Registers this week"
          value={String(overview.registersComplete)}
          of={String(overview.registersDue)}
          caption={
            outstanding.length === 0
              ? 'Every class has marked its register'
              : `Still open: ${outstanding
                  .slice(0, NAMED_OUTSTANDING)
                  .map((entry) => entry.className)
                  .join(', ')}${unnamed > 0 ? ` and ${unnamed} more` : ''}`
          }
          isWarning={outstanding.length > 0}
          link={{ href: '#sunday-report', label: 'See the Sunday report' }}
        />
        <Tile
          icon={<Coins className="h-4 w-4" />}
          label="Offering this week"
          value={formatNaira(overview.offeringThisWeek)}
          caption={`${formatNaira(overview.offeringThisQuarter)} this quarter`}
        />
        <Tile
          icon={<Mic className="h-4 w-4" />}
          label="Last prep class"
          value={overview.prepLastSession === null ? '—' : String(overview.prepLastSession.present)}
          of={
            overview.prepLastSession === null
              ? undefined
              : String(overview.prepLastSession.present + overview.prepLastSession.absent)
          }
          caption={
            overview.prepLastSession === null
              ? 'No session yet'
              : `Present on ${formatDate(overview.prepLastSession.session.sessionDate)}`
          }
        />
        <Tile
          icon={<Ticket className="h-4 w-4" />}
          label="Attending prep online"
          value={String(overview.pendingPassRequests)}
          caption="For the coming Thursday"
          link={{ href: '/admin/workforce', label: 'Open the workforce' }}
        />
        <Tile
          icon={<UserRoundPlus className="h-4 w-4" />}
          label="Visitors ready to enrol"
          value={String(overview.visitorsAwaitingConversion)}
          caption="On a third visit or more"
          link={{ href: '/admin/classes', label: 'View classes' }}
        />
      </div>
    </>
  );
}

/** The year, quarter and week in one line, with how far through the quarter the school is. */
function YearStrip({ overview }: { overview: AdminOverview }) {
  const week = overview.weekOrdinal;
  const progress =
    week === null || overview.totalWeeks === 0
      ? null
      : Math.round((week / overview.totalWeeks) * 100);

  return (
    <Card className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
      <div className="min-w-0">
        <p className="label-micro">{overview.year.label}</p>
        <p className="text-lg font-bold text-slate-900">
          {overview.quarter?.label ?? 'Between quarters'}
          {week === null ? null : (
            <span className="font-medium text-slate-500">
              {' '}
              · Week {week} of {overview.totalWeeks}
            </span>
          )}
        </p>
      </div>

      {progress === null ? (
        <p className="text-sm text-slate-500">The quarter has not started yet.</p>
      ) : (
        <div className="w-full sm:w-64">
          <div className="flex justify-between text-xs text-slate-500">
            <span>Quarter progress</span>
            <span className="tabular-nums">{progress}%</span>
          </div>
          <div aria-hidden className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}
    </Card>
  );
}

type TileHref = '#sunday-report' | '/admin/workforce' | '/admin/classes';

/**
 * One figure, the same shape every time: what it is, the number, what the number means, and where
 * to act on it. Equal heights, so a row of them reads as a row.
 */
function Tile({
  icon,
  label,
  value,
  of,
  caption,
  isWarning = false,
  link,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  /** The whole the value is out of, shown smaller beside it. */
  of?: string | undefined;
  caption: string;
  isWarning?: boolean;
  link?: { href: TileHref; label: string };
}) {
  const linkClass =
    '-ml-2 mt-2 inline-flex min-h-9 items-center gap-1 self-start rounded-lg px-2 text-sm font-medium text-primary hover:bg-primary-subtle';

  return (
    <Card className="flex h-full flex-col p-4">
      <div className="flex items-center gap-2">
        <span
          className={cn(
            'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
            isWarning ? 'bg-warning-subtle text-amber-600' : 'bg-primary-subtle text-primary',
          )}
        >
          {icon}
        </span>
        <p className="label-micro">{label}</p>
      </div>

      <p className="mt-3 flex items-baseline gap-1 tabular-nums">
        <span
          className={cn('text-2xl font-bold', isWarning ? 'text-amber-700' : 'text-slate-900')}
        >
          {value}
        </span>
        {of === undefined ? null : (
          <span className="text-sm font-medium text-slate-400">/ {of}</span>
        )}
      </p>
      <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{caption}</p>

      {link === undefined ? null : (
        <div className="mt-auto">
          {/* A hash is a jump within this page, which typed routes do not describe. */}
          {link.href.startsWith('#') ? (
            <a href={link.href} className={linkClass}>
              {link.label}
              <ArrowRight aria-hidden className="h-3.5 w-3.5" />
            </a>
          ) : (
            <Link href={link.href as Exclude<TileHref, '#sunday-report'>} className={linkClass}>
              {link.label}
              <ArrowRight aria-hidden className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      )}
    </Card>
  );
}
