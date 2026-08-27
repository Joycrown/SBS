'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { BookOpenCheck, Users } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Skeleton,
  Tabs,
  type TabItem,
} from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import { loadFailureMessage } from '@/lib/utils/errorMessage';
import type { ClassWithContext } from '@/lib/data/repository';
import type { Category } from '@/lib/data/types';

export function ClassesScreen() {
  const repository = useMemo(() => getRepository(), []);

  const [categories, setCategories] = useState<Category[]>([]);
  const [classes, setClasses] = useState<ClassWithContext[]>([]);
  const [active, setActive] = useState('all');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(true);

  const load = useCallback(async () => {
    setBusy(true);
    setLoadError(null);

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
      setLoadError(loadFailureMessage(error, 'classes'));
    } finally {
      setBusy(false);
    }
  }, [repository]);

  useEffect(() => {
    void load();
  }, [load]);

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

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<BookOpenCheck className="h-5 w-5" />}
          title="Could not load classes"
          description={loadError}
          action={<Button onClick={() => void load()}>Try again</Button>}
        />
      </Card>
    );
  }

  if (isBusy && classes.length === 0) {
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        {[0, 1, 2, 3].map((n) => (
          <Skeleton key={n} className="h-40 w-full" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Card className="px-2">
        <Tabs label="Filter by category" items={tabs} value={active} onChange={setActive} />
      </Card>

      <div className="grid gap-3 sm:grid-cols-2">
        {visible.map((entry) => {
          const teachers = entry.assignments.filter((row) => row.assignment.position === 'teacher');
          const secretary = entry.assignments.find(
            (row) => row.assignment.position === 'secretary',
          );
          const atCapacity = entry.enrolledCount >= entry.class.capacity;

          return (
            <Card key={entry.class.id}>
              <CardHeader
                title={entry.class.name}
                subtitle={entry.category.name}
                action={
                  <Badge tone={atCapacity ? 'warning' : 'primary'}>
                    {entry.enrolledCount} of {entry.class.capacity}
                  </Badge>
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

                {entry.assignments.length < 3 ? (
                  <p className="text-xs text-amber-700">
                    Needs {3 - entry.assignments.length} more workforce{' '}
                    {entry.assignments.length === 2 ? 'member' : 'members'}
                  </p>
                ) : null}

                <Link
                  href={`/admin/classes/${entry.class.id}` as `/admin/classes/${string}`}
                  className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-primary hover:bg-primary-subtle"
                >
                  <Users aria-hidden className="h-4 w-4" />
                  View roster
                </Link>
              </div>
            </Card>
          );
        })}
      </div>

      {visible.length === 0 ? (
        <Card>
          <EmptyState
            icon={<BookOpenCheck className="h-5 w-5" />}
            title="No classes in this category"
            description="Create a class for the active school year."
          />
        </Card>
      ) : null}
    </div>
  );
}
