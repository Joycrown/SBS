'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  ClipboardList,
  Coins,
  Mic,
  Ticket,
  UserRoundPlus,
  Users,
} from 'lucide-react';
import { Badge, Card, CardHeader, EmptyState, Skeleton } from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import { loadFailureMessage } from '@/lib/utils/errorMessage';
import type { AdminOverview } from '@/lib/data/repository';
import { TODAY } from '@/lib/domain/clock';
import { formatNaira } from '@/lib/domain/register';

export function AdminDashboard() {
  const repository = useMemo(() => getRepository(), []);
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

  if (overview === null) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-28 w-full" />
        <div className="grid gap-3 sm:grid-cols-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    );
  }

  const totalStudents = overview.enrolmentByCategory.reduce(
    (sum, entry) => sum + entry.students,
    0,
  );

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="label-micro">{overview.year.label}</p>
            <p className="text-lg font-bold text-slate-900">
              {overview.quarter?.label ?? 'Between quarters'}
            </p>
            {overview.weekOrdinal === null ? (
              <p className="mt-0.5 text-xs text-slate-500">The quarter has not started yet.</p>
            ) : (
              <p className="mt-0.5 text-xs text-slate-500">
                Week {overview.weekOrdinal} of {overview.totalWeeks}
              </p>
            )}
          </div>
          <Badge tone={overview.registersComplete === overview.registersDue ? 'success' : 'warning'}>
            {overview.registersComplete} of {overview.registersDue} registers complete
          </Badge>
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat
          icon={<Users className="h-4 w-4" />}
          label="Students enrolled"
          value={String(totalStudents)}
          detail={overview.enrolmentByCategory
            .map((entry) => `${entry.category.name} ${entry.students}`)
            .join(' · ')}
        />
        <Stat
          icon={<Coins className="h-4 w-4" />}
          label="Offering this week"
          value={formatNaira(overview.offeringThisWeek)}
          detail={`${formatNaira(overview.offeringThisQuarter)} this quarter`}
        />
        <Stat
          icon={<Mic className="h-4 w-4" />}
          label="Last prep class"
          value={
            overview.prepLastSession === null
              ? '—'
              : `${overview.prepLastSession.present} present`
          }
          detail={
            overview.prepLastSession === null
              ? 'No session yet'
              : `${overview.prepLastSession.absent} absent on ${overview.prepLastSession.session.sessionDate}`
          }
        />
      </div>

      {overview.outstandingClasses.length > 0 ? (
        <Card className="overflow-hidden">
          <CardHeader
            title="Registers outstanding"
            subtitle={`${overview.outstandingClasses.length} classes have students unmarked this week`}
          />
          <ul className="divide-y divide-slate-100">
            {overview.outstandingClasses.map((entry) => (
              <li
                key={entry.classId}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <AlertTriangle aria-hidden className="h-4 w-4 shrink-0 text-amber-600" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {entry.className}
                    </p>
                    <p className="text-xs text-slate-400">
                      {entry.unmarked} {entry.unmarked === 1 ? 'student' : 'students'} unmarked
                    </p>
                  </div>
                </div>
                <Link
                  href="/admin/classes"
                  className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2.5 text-sm font-semibold text-primary hover:bg-primary-subtle"
                >
                  Open
                  <ArrowRight aria-hidden className="h-3.5 w-3.5" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <Card className="p-4">
          <p className="text-sm text-slate-600">
            Every class has recorded this week&apos;s register.
          </p>
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="p-4">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-subtle text-primary">
              <Ticket aria-hidden className="h-4 w-4" />
            </span>
            <p className="label-micro">Attending prep online</p>
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900">{overview.pendingPassRequests}</p>
          <p className="mt-0.5 text-xs text-slate-500">for the coming Thursday</p>
          <Link
            href="/admin/workforce"
            className="-ml-2 mt-1 inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-primary hover:bg-primary-subtle"
          >
            Open the workforce
          </Link>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-warning-subtle text-amber-600">
              <UserRoundPlus aria-hidden className="h-4 w-4" />
            </span>
            <p className="label-micro">Visitors ready to enrol</p>
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900">
            {overview.visitorsAwaitingConversion}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">on a third visit or more</p>
          <Link
            href="/admin/classes"
            className="-ml-2 mt-1 inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-primary hover:bg-primary-subtle"
          >
            View classes
          </Link>
        </Card>
      </div>
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  detail,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-subtle text-primary">
          {icon}
        </span>
        <p className="label-micro">{label}</p>
      </div>
      <p className="mt-2 text-xl font-bold text-slate-900">{value}</p>
      <p className="mt-0.5 truncate text-xs text-slate-500">{detail}</p>
    </Card>
  );
}
