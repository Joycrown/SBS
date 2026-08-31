'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Download, GraduationCap, UserPlus } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Pagination,
  SearchInput,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import { loadFailureMessage } from '@/lib/utils/errorMessage';
import { NewStudentFlow } from './NewStudentFlow';
import type { ClassWithContext } from '@/lib/data/repository';
import type { Category, Student } from '@/lib/data/types';

const PAGE_SIZE = 25;

export function StudentsScreen() {
  const repository = useMemo(() => getRepository(), []);

  const [categories, setCategories] = useState<Category[]>([]);
  const [classes, setClasses] = useState<ClassWithContext[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [classId, setClassId] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [offset, setOffset] = useState(0);
  const [isBusy, setBusy] = useState(true);
  const [isAdding, setAdding] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const year = await repository.getActiveSchoolYear();
        if (year === null) throw new Error('No active school year');

        const [categoryRows, classRows] = await Promise.all([
          repository.listCategories(),
          repository.listClasses(year.id),
        ]);
        setCategories(categoryRows);
        setClasses(classRows);
      } catch (error) {
        setLoadError(loadFailureMessage(error, 'filters'));
      }
    })();
  }, [repository]);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const page = await repository.listStudents({
        ...(search === '' ? {} : { search }),
        ...(categoryId === '' ? {} : { categoryId }),
        ...(classId === '' ? {} : { classId }),
        ...(showArchived ? { includeInactive: true } : {}),
        limit: PAGE_SIZE,
        offset,
      });
      setStudents(page.rows);
      setTotal(page.total);
      setLoadError(null);
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'students'));
    } finally {
      setBusy(false);
    }
  }, [repository, search, categoryId, classId, showArchived, offset]);

  useEffect(() => {
    void load();
  }, [load]);

  const visibleClasses = useMemo(
    () =>
      categoryId === ''
        ? classes
        : classes.filter((entry) => entry.class.categoryId === categoryId),
    [classes, categoryId],
  );

  /**
   * Changes a filter and restarts paging together.
   *
   * Resetting the offset in an effect on the filters instead meant every filter change fetched
   * twice — once for the new filter against the old offset, then again once the effect zeroed it —
   * and on mount the reset fired against the initial state, so simply opening the screen issued the
   * same query twice. Both updates in one handler are batched into a single render, so `load` runs
   * once with the values that actually apply.
   */
  const applyFilter = useCallback((change: () => void) => {
    change();
    setOffset(0);
  }, []);

  async function exportCsv(): Promise<void> {
    const header = ['student_code', 'full_name', 'gender', 'phone', 'email', 'class'];
    const classNameById = new Map(classes.map((entry) => [entry.class.id, entry.class.name]));

    // Resolve each student's own class rather than assuming the active filter. One query for the
    // whole page, not one per student.
    const openByStudent = await repository.listOpenEnrollments(students.map((row) => row.id));

    const rows = students.map((student) => {
      const open = openByStudent.get(student.id);

      return [
        student.studentCode,
        quote(student.fullName),
        student.gender,
        student.phone ?? '',
        student.email ?? '',
        quote(open === undefined ? '' : (classNameById.get(open.classId) ?? '')),
      ].join(',');
    });

    download([header.join(','), ...rows].join('\n'), 'sbs-students.csv');
  }

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <SearchInput
            value={search}
            onChange={(next) => applyFilter(() => setSearch(next))}
            placeholder="Search name or student code"
            className="flex-1"
          />
          <Select
            aria-label="Filter by category"
            value={categoryId}
            onChange={(event) => {
              const next = event.target.value;
              applyFilter(() => {
                setCategoryId(next);
                setClassId('');
              });
            }}
            className="sm:w-44"
          >
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filter by class"
            value={classId}
            onChange={(event) => {
              const next = event.target.value;
              applyFilter(() => setClassId(next));
            }}
            className="sm:w-40"
          >
            <option value="">All classes</option>
            {visibleClasses.map((entry) => (
              <option key={entry.class.id} value={entry.class.id}>
                {entry.class.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone="primary">
              {total} {total === 1 ? 'student' : 'students'}
            </Badge>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(event) => {
                  const next = event.target.checked;
                  applyFilter(() => setShowArchived(next));
                }}
                className="h-4 w-4 rounded border-slate-300 text-primary focus:ring-2 focus:ring-primary/40"
              />
              Include archived
            </label>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={() => void exportCsv()}
              disabled={students.length === 0}
            >
              <Download aria-hidden className="h-4 w-4" />
              Export view
            </Button>
            <Button onClick={() => setAdding(true)}>
              <UserPlus aria-hidden className="h-4 w-4" />
              Add student
            </Button>
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {loadError !== null ? (
          <EmptyState
            icon={<GraduationCap className="h-5 w-5" />}
            title="Could not load students"
            description={loadError}
            action={<Button onClick={() => void load()}>Try again</Button>}
          />
        ) : isBusy && students.length === 0 ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3, 4].map((n) => (
              <Skeleton key={n} className="h-12 w-full" />
            ))}
          </div>
        ) : students.length === 0 ? (
          <EmptyState
            icon={<GraduationCap className="h-5 w-5" />}
            title="No students match"
            description="Try a different name, code or filter."
          />
        ) : (
          <>
            <Table caption="Students">
              <TableHead>
                <TableRow>
                  <TableHeaderCell isPinned>Student</TableHeaderCell>
                  <TableHeaderCell>Code</TableHeaderCell>
                  <TableHeaderCell>Gender</TableHeaderCell>
                  <TableHeaderCell>Contact</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {students.map((student) => (
                  <TableRow key={student.id}>
                    <TableCell isPinned>
                      <div className="flex min-h-11 items-center gap-2">
                        <Link
                          href={`/admin/students/${student.id}` as `/admin/students/${string}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {student.fullName}
                        </Link>
                        {student.isActive ? null : <Badge tone="neutral">Archived</Badge>}
                      </div>
                    </TableCell>
                    <TableCell className="text-slate-500">{student.studentCode}</TableCell>
                    <TableCell className="capitalize">{student.gender}</TableCell>
                    <TableCell className="text-slate-500">
                      {student.phone ?? student.email ?? '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="border-t border-slate-100 px-3">
              <Pagination
                total={total}
                pageSize={PAGE_SIZE}
                offset={offset}
                onOffsetChange={setOffset}
              />
            </div>
          </>
        )}
      </Card>

      <NewStudentFlow
        isOpen={isAdding}
        classes={classes}
        onClose={() => setAdding(false)}
        onCreated={load}
      />
    </div>
  );
}

function quote(value: string): string {
  return value.includes(',') || value.includes('"') ? `"${value.replace(/"/g, '""')}"` : value;
}

function download(content: string, filename: string): void {
  // A BOM keeps Excel from mangling names with diacritics.
  const blob = new Blob([`﻿${content}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
