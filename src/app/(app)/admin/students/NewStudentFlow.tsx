'use client';

import { useState } from 'react';
import { Button, Field, Modal, Select, useToast } from '@/components/ui';
import { NewStudentModal } from '@/app/(app)/class/students/NewStudentModal';
import { getRepository } from '@/lib/data/provider';
import type { ClassWithContext } from '@/lib/data/repository';
import type { Uuid } from '@/lib/data/types';

export interface NewStudentFlowProps {
  isOpen: boolean;
  classes: readonly ClassWithContext[];
  onClose: () => void;
  onCreated: () => Promise<void>;
}

/**
 * Adding a student from the admin list, where no class is implied. A student's category comes from
 * the class they join, so the class is chosen first and the existing roster form does the rest.
 */
export function NewStudentFlow({ isOpen, classes, onClose, onCreated }: NewStudentFlowProps) {
  const [classId, setClassId] = useState<Uuid | ''>('');
  const { notify } = useToast();

  const chosen = classes.find((entry) => entry.class.id === classId) ?? null;

  function close(): void {
    setClassId('');
    onClose();
  }

  if (chosen !== null) {
    return (
      <NewStudentModal
        isOpen
        categoryCode={chosen.category.code}
        className={chosen.class.name}
        onClose={close}
        onCheckDuplicates={(input) => getRepository().findContactMatches(input)}
        onCheckName={(fullName) => getRepository().findNameMatch(fullName)}
        onCreate={async (input) => {
          const student = await getRepository().createStudent(input, chosen.class.id);
          notify('success', `${student.fullName} enrolled as ${student.studentCode}`);
          await onCreated();
        }}
      />
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={close}
      title="Add student"
      description="Choose the class to enrol them into"
      footer={
        <Button variant="outline" size="sm" onClick={close}>
          Cancel
        </Button>
      }
    >
      {classes.length === 0 ? (
        <p className="text-sm text-slate-500">
          There are no classes in the active school year yet. Create one before enrolling students.
        </p>
      ) : (
        <Field label="Class" required hint="Sets the student's category and code">
          <Select value={classId} onChange={(event) => setClassId(event.target.value)}>
            <option value="">Select a class</option>
            {classes.map((entry) => (
              <option key={entry.class.id} value={entry.class.id}>
                {entry.class.name} · {entry.category.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
    </Modal>
  );
}
