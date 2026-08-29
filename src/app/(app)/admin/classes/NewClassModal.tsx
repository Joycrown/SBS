'use client';

import { useEffect, useState } from 'react';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import type { CreateClassInput } from '@/lib/data/repository';
import type { Category } from '@/lib/data/types';
import { saveFailureMessage } from '@/lib/utils/errorMessage';

export interface NewClassModalProps {
  isOpen: boolean;
  categories: readonly Category[];
  /** The category tab in view, so the common case needs no choosing. */
  defaultCategoryId?: string;
  onClose: () => void;
  onCreate: (input: CreateClassInput) => Promise<void>;
}

const DEFAULT_CAPACITY = '15';

export function NewClassModal({
  isOpen,
  categories,
  defaultCategoryId,
  onClose,
  onCreate,
}: NewClassModalProps) {
  const [categoryId, setCategoryId] = useState(defaultCategoryId ?? '');
  const [name, setName] = useState('');
  const [capacity, setCapacity] = useState(DEFAULT_CAPACITY);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);

  // Follows the tab while the form is closed, so opening it lands on the category being looked at.
  useEffect(() => {
    if (!isOpen) setCategoryId(defaultCategoryId ?? '');
  }, [isOpen, defaultCategoryId]);

  function close(): void {
    setName('');
    setCapacity(DEFAULT_CAPACITY);
    setError(null);
    onClose();
  }

  async function handleSubmit(): Promise<void> {
    if (categoryId === '') {
      setError('Choose a category');
      return;
    }
    if (name.trim() === '') {
      setError('Give the class a name');
      return;
    }

    const size = Number(capacity);
    if (!Number.isInteger(size) || size <= 0) {
      setError('Capacity has to be a whole number above zero');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      await onCreate({ categoryId, name: name.trim(), capacity: size });
      setName('');
      setCapacity(DEFAULT_CAPACITY);
      onClose();
    } catch (failure) {
      // The repository names a clash — "A class with that name already exists in this category" —
      // which is the whole of what someone needs to fix it.
      setError(saveFailureMessage(failure, 'add that class'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={close}
      title="Add a class"
      description="Its Sundays are created with it, so the register works from the first week"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={close}>
            Cancel
          </Button>
          <Button size="sm" isLoading={isSaving} onClick={() => void handleSubmit()}>
            Add class
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error === null ? null : <p className="text-sm text-danger">{error}</p>}

        <Field label="Category" required>
          <Select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
            <option value="">Select a category</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Name" required hint="Unique within the category, such as Adults B">
          <Input
            name="className"
            value={name}
            placeholder="Adults B"
            onChange={(event) => setName(event.target.value)}
          />
        </Field>

        <Field label="Capacity" hint="Roughly 10–15 students to a class">
          <Input
            inputMode="numeric"
            value={capacity}
            onChange={(event) => setCapacity(event.target.value)}
          />
        </Field>
      </div>
    </Modal>
  );
}
