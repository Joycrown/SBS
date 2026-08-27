'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Field, Select, useToast } from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import type { ClassWithContext } from '@/lib/data/repository';
import type { ClassPosition, Uuid } from '@/lib/data/types';
import { POSITION_LABEL } from '@/lib/domain/labels';
import { saveFailureMessage } from '@/lib/utils/errorMessage';

export interface AssignClassControlProps {
  profileId: Uuid;
  fullName: string;
  /** Their class this year, or null when unassigned. */
  classId: Uuid | null;
  position: ClassPosition | null;
  /** Fixed when assigning from within a class, so the class cannot be changed by mistake. */
  lockedClassId?: Uuid;
  onChanged: () => void | Promise<void>;
}

/**
 * Assigning a worker to a class, or moving them.
 *
 * One control for both entry points: the workforce record, where the class is chosen, and a class's
 * own panel, where the class is already decided and only the position is picked.
 */
export function AssignClassControl({
  profileId,
  fullName,
  classId,
  position,
  lockedClassId,
  onChanged,
}: AssignClassControlProps) {
  const repository = useMemo(() => getRepository(), []);
  const { notify } = useToast();

  const [classes, setClasses] = useState<ClassWithContext[] | null>(null);
  const [chosenClass, setChosenClass] = useState<string>(lockedClassId ?? classId ?? '');
  const [chosenPosition, setChosenPosition] = useState<ClassPosition>(position ?? 'teacher');
  const [isSaving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const year = await repository.getActiveSchoolYear().catch(() => null);
      if (year === null || cancelled) return;

      const rows = await repository.listClasses(year.id).catch(() => []);
      if (!cancelled) setClasses(rows);
    })();

    return () => {
      cancelled = true;
    };
  }, [repository]);

  // Follows the record: reassigning elsewhere and coming back should show where they now are.
  useEffect(() => {
    setChosenClass(lockedClassId ?? classId ?? '');
    setChosenPosition(position ?? 'teacher');
  }, [classId, position, lockedClassId]);

  const save = useCallback(async () => {
    if (chosenClass === '') return;

    setSaving(true);
    try {
      await repository.assignToClass(profileId, chosenClass, chosenPosition);
      const name = classes?.find((entry) => entry.class.id === chosenClass)?.class.name;
      notify('success', `${fullName} assigned to ${name ?? 'the class'}`);
      await onChanged();
    } catch (error) {
      notify('error', saveFailureMessage(error, 'save that assignment'));
    } finally {
      setSaving(false);
    }
  }, [repository, profileId, chosenClass, chosenPosition, classes, fullName, notify, onChanged]);

  const remove = useCallback(async () => {
    setSaving(true);
    try {
      await repository.unassignFromClass(profileId);
      notify('success', `${fullName} is no longer assigned to a class`);
      await onChanged();
    } catch (error) {
      notify('error', saveFailureMessage(error, 'remove that assignment'));
    } finally {
      setSaving(false);
    }
  }, [repository, profileId, fullName, notify, onChanged]);

  const isAssignedHere = classId !== null && classId === chosenClass;
  const unchanged = isAssignedHere && position === chosenPosition;

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {lockedClassId === undefined ? (
          <Field label="Class">
            <Select
              value={chosenClass}
              disabled={classes === null}
              onChange={(event) => setChosenClass(event.target.value)}
            >
              <option value="">Choose a class</option>
              {(classes ?? []).map((entry) => (
                <option key={entry.class.id} value={entry.class.id}>
                  {entry.class.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}

        <Field label="Position" hint="A label — both positions may record the register">
          <Select
            value={chosenPosition}
            onChange={(event) => setChosenPosition(event.target.value as ClassPosition)}
          >
            {(['teacher', 'secretary'] as const).map((value) => (
              <option key={value} value={value}>
                {POSITION_LABEL[value]}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          isLoading={isSaving}
          disabled={chosenClass === '' || unchanged}
          onClick={() => void save()}
        >
          {classId === null ? 'Assign' : isAssignedHere ? 'Save position' : 'Move to this class'}
        </Button>

        {classId === null ? null : (
          <Button variant="outline" size="sm" isLoading={isSaving} onClick={() => void remove()}>
            Unassign
          </Button>
        )}
      </div>

      {/* Said once, where the choice is made: the constraint is easy to forget otherwise. */}
      <p className="text-xs text-slate-500">
        One class per person per school year. Moving them replaces this year&apos;s assignment and
        leaves previous years on their record.
      </p>
    </div>
  );
}
