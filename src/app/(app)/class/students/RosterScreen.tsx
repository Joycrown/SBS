'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronRight, GraduationCap, UserPlus, UserRoundPlus } from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Modal,
  Select,
  Skeleton,
  Tabs,
  useToast,
} from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import { notifyClassWelcome } from '@/lib/email/client';
import { loadFailureMessage } from '@/lib/utils/errorMessage';
import type { ClassWithContext, VisitorRecord } from '@/lib/data/repository';
import type { EnrollmentEndReason, Student, Uuid } from '@/lib/data/types';
import { cn } from '@/lib/utils/cn';
import { NewStudentModal } from './NewStudentModal';
import { StudentProfileCard } from './StudentProfileCard';
import { VisitorProfileCard } from './VisitorProfileCard';

const REMOVAL_REASONS: ReadonlyArray<{ value: EnrollmentEndReason; label: string }> = [
  { value: 'moved_category', label: 'Moved to another category' },
  { value: 'left_school', label: 'Left Sunday Bible School' },
  { value: 'removed', label: 'Removed by the class workforce' },
];

type Tab = 'students' | 'visitors';

interface LoadedState {
  context: ClassWithContext;
  roster: Student[];
  attendedByStudent: Map<string, number>;
  visitors: VisitorRecord[];
}

export function RosterScreen({
  classId,
  canEditRegister = false,
}: {
  classId: Uuid;
  /**
   * Super Admin surfaces link each student on to their full profile, the only place a closed
   * Sunday's register entry can be corrected. Class workforce have no route there.
   */
  canEditRegister?: boolean;
}) {
  const repository = useMemo(() => getRepository(), []);
  const { notify } = useToast();

  const [state, setState] = useState<LoadedState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('students');
  const [selectedId, setSelectedId] = useState<Uuid | null>(null);
  const [removing, setRemoving] = useState<Student | null>(null);
  const [isAdding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);

    try {
      const year = await repository.getActiveSchoolYear();
      if (year === null) throw new Error('No active school year');

      const context = await repository.getClass(classId);
      if (context === null) throw new Error('Class not found');

      const [students, visitors] = await Promise.all([
        repository.listStudents({ classId }),
        repository.listClassVisitors(classId),
      ]);

      const totals = await Promise.all(
        students.rows.map(async (student) => {
          const record = await repository.getStudentTotals(student.id);
          return [student.id, record.presentCount + record.lateCount] as const;
        }),
      );

      setState({
        context,
        roster: students.rows,
        attendedByStudent: new Map(totals),
        visitors: visitors.filter((record) => record.visitor.convertedStudentId === null),
      });
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'the roster'));
    }
  }, [classId, repository]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<GraduationCap className="h-5 w-5" />}
          title="Could not load the roster"
          description={loadError}
          action={<Button onClick={() => void load()}>Try again</Button>}
        />
      </Card>
    );
  }

  if (state === null) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const selected = state.roster.find((student) => student.id === selectedId) ?? null;
  const selectedVisitor =
    state.visitors.find((record) => record.visitor.id === selectedId) ?? null;
  const atCapacity = state.roster.length >= state.context.class.capacity;

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="label-micro">{state.context.category.name}</p>
            <p className="text-lg font-bold text-slate-900">{state.context.class.name}</p>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone={atCapacity ? 'warning' : 'primary'}>
              {state.roster.length} of {state.context.class.capacity}
            </Badge>
            <Button onClick={() => setAdding(true)}>
              <UserPlus aria-hidden className="h-4 w-4" />
              Add student
            </Button>
          </div>
        </div>
        {atCapacity ? (
          <p className="mt-2.5 flex items-center gap-1.5 text-xs text-amber-700">
            <AlertTriangle aria-hidden className="h-3.5 w-3.5" />
            This class is at capacity. You can still add students.
          </p>
        ) : null}
      </Card>

      <Card className="px-2">
        <Tabs
          label="Roster view"
          items={[
            { value: 'students', label: 'Students', count: state.roster.length },
            { value: 'visitors', label: 'Visitors', count: state.visitors.length },
          ]}
          value={tab}
          onChange={(next) => {
            setTab(next);
            setSelectedId(null);
          }}
        />
      </Card>

      {tab === 'students' ? (
        <>
          {selected === null ? null : (
            <StudentProfileCard
              student={selected}
              categoryCode={state.context.category.code}
              attendedCount={state.attendedByStudent.get(selected.id) ?? 0}
              onSave={async (input) => {
                await repository.updateStudent(selected.id, input);
                notify('success', 'Student details updated');
                await load();
              }}
              onRemove={() => setRemoving(selected)}
              {...(canEditRegister ? { fullProfileHref: `/admin/students/${selected.id}` } : {})}
            />
          )}

          <Card className="overflow-hidden">
            <CardHeader
              title="Students"
              subtitle={
                canEditRegister
                  ? 'Select a student to edit details, or open their full profile to correct any Sunday'
                  : 'Select a student to view their profile'
              }
            />
            {state.roster.length === 0 ? (
              <EmptyState
                icon={<GraduationCap className="h-5 w-5" />}
                title="No students enrolled"
                description="Add a student to build the roster."
              />
            ) : (
              <ul>
                {state.roster.map((student) => {
                  const attended = state.attendedByStudent.get(student.id) ?? 0;
                  const isSelected = student.id === selectedId;

                  return (
                    <li key={student.id} className="border-b border-slate-100 last:border-b-0">
                      <button
                        type="button"
                        onClick={() => setSelectedId(isSelected ? null : student.id)}
                        aria-expanded={isSelected}
                        className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40 ${
                          isSelected ? 'bg-primary-subtle' : 'hover:bg-slate-50'
                        }`}
                      >
                        <Avatar fullName={student.fullName} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-slate-900">
                            {student.fullName}
                          </span>
                          <span className="block truncate text-xs text-slate-400">
                            {student.studentCode} · {attended}{' '}
                            {attended === 1 ? 'Sunday' : 'Sundays'} attended
                          </span>
                        </span>
                        <ChevronRight
                          aria-hidden
                          className={`h-4 w-4 shrink-0 transition-transform ${
                            isSelected ? 'rotate-90 text-primary' : 'text-slate-300'
                          }`}
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </>
      ) : null}

      {tab === 'visitors' ? (
        <>
          {selectedVisitor === null ? null : (
            <VisitorProfileCard
              record={selectedVisitor}
              onSave={async (input) => {
                await repository.updateVisitor(selectedVisitor.visitor.id, input);
                notify('success', 'Visitor details updated');
                await load();
              }}
              onConvert={async () => {
                const student = await repository.convertVisitorToStudent(
                  selectedVisitor.visitor.id,
                  classId,
                );
                void notifyClassWelcome(student.id);
                notify('success', `${selectedVisitor.visitor.fullName} is now enrolled`);
                setSelectedId(null);
                setTab('students');
                await load();
              }}
            />
          )}

          <Card className="overflow-hidden">
            <CardHeader
              title="Visitors"
              subtitle={
                state.visitors.length === 0
                  ? 'None recorded this year'
                  : 'Select a visitor to view their profile'
              }
            />
            {state.visitors.length === 0 ? (
              <EmptyState
                icon={<UserRoundPlus className="h-5 w-5" />}
                title="No visitors yet"
                description="Capture a guest from the register so their visits are tracked."
              />
            ) : (
              <ul>
                {state.visitors.map((record) => {
                  const isSelected = record.visitor.id === selectedId;

                  return (
                    <li
                      key={record.visitor.id}
                      className="border-b border-slate-100 last:border-b-0"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedId(isSelected ? null : record.visitor.id)}
                        aria-expanded={isSelected}
                        className={cn(
                          'flex w-full items-center gap-3 px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40',
                          isSelected ? 'bg-primary-subtle' : 'hover:bg-slate-50',
                        )}
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-warning-subtle text-amber-600">
                          <UserRoundPlus aria-hidden className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-slate-900">
                            {record.visitor.fullName}
                          </span>
                          <span className="block truncate text-xs text-slate-400">
                            {record.visitor.phone ?? 'No phone'} · {record.attendedCount} of{' '}
                            {record.sessionsMarked}{' '}
                            {record.sessionsMarked === 1 ? 'Sunday' : 'Sundays'} attended
                          </span>
                        </span>
                        {record.isConvertible ? <Badge tone="primary">Ready</Badge> : null}
                        <ChevronRight
                          aria-hidden
                          className={cn(
                            'h-4 w-4 shrink-0 transition-transform',
                            isSelected ? 'rotate-90 text-primary' : 'text-slate-300',
                          )}
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </>
      ) : null}


      <RemoveStudentModal
        student={removing}
        onClose={() => setRemoving(null)}
        onConfirm={async (student, reason) => {
          await repository.removeFromClass(student.id, classId, reason);
          notify('success', `${student.fullName} removed. Past records are preserved.`);
          setRemoving(null);
          setSelectedId(null);
          await load();
        }}
      />

      <NewStudentModal
        isOpen={isAdding}
        categoryCode={state.context.category.code}
        className={state.context.class.name}
        onClose={() => setAdding(false)}
        onCheckDuplicates={(input) => repository.findContactMatches(input)}
        onCheckName={(fullName) => repository.findNameMatch(fullName)}
        onCreate={async (input) => {
          const student = await repository.createStudent(input, classId);
          notify('success', `${student.fullName} enrolled as ${student.studentCode}`);
          await load();
        }}
      />
    </div>
  );
}

function RemoveStudentModal({
  student,
  onClose,
  onConfirm,
}: {
  student: Student | null;
  onClose: () => void;
  onConfirm: (student: Student, reason: EnrollmentEndReason) => Promise<void>;
}) {
  const [reason, setReason] = useState<EnrollmentEndReason>('moved_category');
  const [isSaving, setSaving] = useState(false);

  return (
    <Modal
      isOpen={student !== null}
      onClose={onClose}
      title="Remove from class"
      description="Past register entries and scores are preserved."
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="dangerSolid"
            size="sm"
            isLoading={isSaving}
            onClick={() => {
              if (student === null) return;
              setSaving(true);
              void onConfirm(student, reason).finally(() => setSaving(false));
            }}
          >
            Remove
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          {student?.fullName} will no longer appear on future registers for this class. Sundays
          already recorded keep their scores.
        </p>

        <Field label="Reason" required>
          <Select
            value={reason}
            onChange={(event) => setReason(event.target.value as EnrollmentEndReason)}
          >
            {REMOVAL_REASONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Modal>
  );
}
