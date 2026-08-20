'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Download, GraduationCap, Upload } from 'lucide-react';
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
  const [offset, setOffset] = useState(0);
  const [isBusy, setBusy] = useState(true);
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
        setLoadError(error instanceof Error ? error.message : 'Could not load filters');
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
        limit: PAGE_SIZE,
        offset,
      });
      setStudents(page.rows);
      setTotal(page.total);
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load students');
    } finally {
      setBusy(false);
    }
  }, [repository, search, categoryId, classId, offset]);

  useEffect(() => {
    void load();
  }, [load]);

  // Filters describe a different result set, so paging restarts.
  useEffect(() => {
    setOffset(0);
  }, [search, categoryId, classId]);

  const visibleClasses = useMemo(
    () =>
      categoryId === ''
        ? classes
        : classes.filter((entry) => entry.class.categoryId === categoryId),
    [classes, categoryId],
  );

  async function exportCsv(): Promise<void> {
    const header = ['student_code', 'full_name', 'gender', 'phone', 'email', 'class'];
    const classNameById = new Map(classes.map((entry) => [entry.class.id, entry.class.name]));

    // Resolve each student's own class rather than assuming the active filter.
    const rows = await Promise.all(
      students.map(async (student) => {
        const enrollments = await repository.listEnrollments(student.id);
        const open = enrollments.find((entry) => entry.endedOn === null);

        return [
          student.studentCode,
          quote(student.fullName),
          student.gender,
          student.phone ?? '',
          student.email ?? '',
          quote(open === undefined ? '' : (classNameById.get(open.classId) ?? '')),
        ].join(',');
      }),
    );

    download([header.join(','), ...rows].join('\n'), 'sbs-students.csv');
  }

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search name or student code"
            className="flex-1"
          />
          <Select
            aria-label="Filter by category"
            value={categoryId}
            onChange={(event) => {
              setCategoryId(event.target.value);
              setClassId('');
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
            onChange={(event) => setClassId(event.target.value)}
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
          <Badge tone="primary">
            {total} {total === 1 ? 'student' : 'students'}
          </Badge>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={() => void exportCsv()}
              disabled={students.length === 0}
            >
              <Download aria-hidden className="h-4 w-4" />
              Export view
            </Button>
            <Link
              href="/admin/students/import"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <Upload aria-hidden className="h-4 w-4" />
              Import CSV
            </Link>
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
                      <Link
                        href={`/admin/students/${student.id}` as `/admin/students/${string}`}
                        className="flex min-h-11 items-center font-medium text-primary hover:underline"
                      >
                        {student.fullName}
                      </Link>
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
