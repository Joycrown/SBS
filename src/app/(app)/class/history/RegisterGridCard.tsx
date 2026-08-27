'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Grid3x3 } from 'lucide-react';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import type { RegisterGrid } from '@/lib/data/repository';
import { TODAY } from '@/lib/domain/clock';
import { rowScore } from '@/lib/domain/register';
import { cn } from '@/lib/utils/cn';

const MARK: Record<string, { label: string; className: string }> = {
  present: { label: 'P', className: 'bg-success-subtle text-success' },
  late: { label: 'L', className: 'bg-warning-subtle text-amber-700' },
  absent: { label: 'A', className: 'bg-danger-subtle text-danger' },
};

export function RegisterGridCard({
  classId,
  quarterId,
}: {
  classId: string;
  quarterId: string;
}) {
  const repository = useMemo(() => getRepository(), []);
  const [grid, setGrid] = useState<RegisterGrid | null>(null);

  const load = useCallback(async () => {
    setGrid(await repository.getRegisterGrid(classId, quarterId, TODAY));
  }, [repository, classId, quarterId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (grid === null) return <Skeleton className="h-64 w-full" />;

  if (grid.sessions.length === 0 || grid.rows.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<Grid3x3 className="h-5 w-5" />}
          title="No grid to show"
          description="Sundays appear here once the quarter has begun and a register is taken."
        />
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Score grid"
        subtitle={`${grid.rows.length} students across ${grid.sessions.length} Sundays`}
        action={<Badge tone="neutral">P present · L late · A absent</Badge>}
      />
      <Table caption="Register scores by student and Sunday">
        <TableHead>
          <TableRow>
            <TableHeaderCell isPinned>Student</TableHeaderCell>
            {grid.sessions.map((session) => (
              <TableHeaderCell key={session.id} className="text-center">
                W{session.weekOrdinal}
              </TableHeaderCell>
            ))}
            <TableHeaderCell className="text-right">Total</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {grid.rows.map((row) => (
            <TableRow key={row.student.id}>
              <TableCell isPinned className="whitespace-nowrap font-medium text-slate-900">
                {row.student.fullName}
              </TableCell>
              {row.entries.map((cell) => (
                <TableCell key={cell.sessionId} className="p-1 text-center">
                  {cell.entry === null ? (
                    <span className="text-xs text-slate-300">—</span>
                  ) : (
                    <span
                      title={`${MARK[cell.entry.attendance]?.label ?? ''} · ${rowScore({
                        studentId: row.student.id,
                        attendance: cell.entry.attendance,
                        participation: cell.entry.participationScore,
                        classwork: cell.entry.classworkScore,
                        save: 'clean',
                      })}/50`}
                      className={cn(
                        'inline-flex h-7 w-7 items-center justify-center rounded-md text-xs font-bold',
                        MARK[cell.entry.attendance]?.className ?? '',
                      )}
                    >
                      {MARK[cell.entry.attendance]?.label ?? '?'}
                    </span>
                  )}
                </TableCell>
              ))}
              <TableCell className="whitespace-nowrap text-right font-semibold text-primary">
                {row.total}
                <span className="text-xs font-normal text-slate-400">
                  /{row.recorded * 50}
                </span>
              </TableCell>
            </TableRow>
          ))}

          <TableRow className="bg-slate-50">
            <TableCell isPinned className="whitespace-nowrap font-semibold text-slate-700">
              Class average
            </TableCell>
            {grid.sessionTotals.map((total) => (
              <TableCell key={total.sessionId} className="text-center text-xs text-slate-600">
                {total.average === 0 ? '—' : total.average.toFixed(0)}
              </TableCell>
            ))}
            <TableCell />
          </TableRow>
        </TableBody>
      </Table>
    </Card>
  );
}
