'use client';

import { useState } from 'react';
import { UserPlus, Users } from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  Checkbox,
  ChipGroup,
  EmptyState,
  Field,
  Input,
  Modal,
  Pagination,
  SearchInput,
  Select,
  Skeleton,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tabs,
  Textarea,
  ToastProvider,
  useToast,
} from '@/components/ui';
import { Stepper } from '@/components/ui/Stepper';
import type { AttendanceStatus } from '@/lib/data/types';
import { MAX_CLASSWORK, MAX_PARTICIPATION, sessionScore } from '@/lib/domain/scoring';

const ATTENDANCE_OPTIONS = [
  { value: 'present', label: 'Present', tone: 'success' as const },
  { value: 'late', label: 'Late', tone: 'warning' as const },
  { value: 'absent', label: 'Absent', tone: 'danger' as const },
] satisfies ReadonlyArray<{
  value: AttendanceStatus;
  label: string;
  tone: 'success' | 'warning' | 'danger';
}>;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="label-micro">{title}</h2>
      <div className="card p-4 sm:p-5">{children}</div>
    </section>
  );
}

function ToastDemo() {
  const { notify } = useToast();

  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="secondary" onClick={() => notify('success', 'Register saved')}>
        Success
      </Button>
      <Button size="sm" variant="secondary" onClick={() => notify('error', 'Could not save row')}>
        Error
      </Button>
      <Button size="sm" variant="secondary" onClick={() => notify('info', 'Offering recorded')}>
        Info
      </Button>
    </div>
  );
}

export function UiGallery() {
  const [attendance, setAttendance] = useState<AttendanceStatus | null>('present');
  const [participation, setParticipation] = useState<number | null>(14);
  const [classwork, setClasswork] = useState<number | null>(11);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'roster' | 'visitors'>('roster');
  const [offset, setOffset] = useState(0);
  const [isModalOpen, setModalOpen] = useState(false);

  const isAbsent = attendance === 'absent';
  const total =
    attendance === null
      ? 0
      : sessionScore({
          attendance,
          participation: participation ?? 0,
          classwork: classwork ?? 0,
        });

  return (
    <ToastProvider>
      <main className="mx-auto max-w-3xl space-y-8 p-4 sm:p-6">
        <header>
          <h1 className="text-xl font-bold text-primary">UI gallery</h1>
          <p className="mt-1 text-sm text-slate-500">
            Every primitive in every state. Development only.
          </p>
        </header>

        <Section title="Brand palette">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { name: 'primary', className: 'bg-primary' },
              { name: 'primary-light', className: 'bg-primary-light' },
              { name: 'primary-subtle', className: 'bg-primary-subtle' },
              { name: 'brand-red', className: 'bg-brand-red' },
              { name: 'success', className: 'bg-success' },
              { name: 'warning', className: 'bg-warning' },
              { name: 'danger', className: 'bg-danger' },
              { name: 'slate-100', className: 'bg-slate-100' },
            ].map((swatch) => (
              <div key={swatch.name} className="space-y-1.5">
                <div className={`h-14 rounded-xl border border-slate-100 ${swatch.className}`} />
                <p className="text-xs text-slate-500">{swatch.name}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-slate-500">
            Brand red is reserved for the logo and hairline accents. Absence and destructive actions
            use the semantic danger token.
          </p>
        </Section>

        <Section title="Buttons">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button>Primary</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="outline">Outline</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="danger">Danger</Button>
              <Button variant="dangerSolid">Danger solid</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm">Small</Button>
              <Button size="md">Medium</Button>
              <Button size="lg">Large</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button isLoading>Saving</Button>
              <Button disabled>Disabled</Button>
              <Button variant="outline" disabled>
                Disabled outline
              </Button>
            </div>
          </div>
        </Section>

        <Section title="Register row — attendance, scores, total">
          <div className="space-y-4">
            <ChipGroup
              label="Attendance"
              options={ATTENDANCE_OPTIONS}
              value={attendance}
              onChange={setAttendance}
            />
            <div className="flex flex-wrap items-end gap-4">
              <div className="space-y-1.5">
                <p className="label-micro">Participation / {MAX_PARTICIPATION}</p>
                <Stepper
                  label="Participation"
                  value={isAbsent ? 0 : participation}
                  max={MAX_PARTICIPATION}
                  disabled={isAbsent}
                  onChange={setParticipation}
                />
              </div>
              <div className="space-y-1.5">
                <p className="label-micro">Classwork / {MAX_CLASSWORK}</p>
                <Stepper
                  label="Classwork"
                  value={isAbsent ? 0 : classwork}
                  max={MAX_CLASSWORK}
                  disabled={isAbsent}
                  onChange={setClasswork}
                />
              </div>
              <div className="space-y-1.5">
                <p className="label-micro">Total</p>
                <p className="text-2xl font-bold text-primary">
                  {total}
                  <span className="text-sm font-medium text-slate-400">/50</span>
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-500">
              Marking a student absent disables and zeroes both scores.
            </p>
          </div>
        </Section>

        <Section title="Form controls">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" required>
              <Input placeholder="Adebayo Okafor" />
            </Field>
            <Field label="Phone" hint="Optional for students">
              <Input inputMode="tel" placeholder="0803 000 0000" />
            </Field>
            <Field label="Gender">
              <Select defaultValue="">
                <option value="" disabled>
                  Select
                </option>
                <option value="male">Male</option>
                <option value="female">Female</option>
              </Select>
            </Field>
            <Field label="Student code" error="This code is already in use">
              <Input defaultValue="SBS-2026-ADT-0001" />
            </Field>
            <Field label="Address" className="sm:col-span-2">
              <Textarea placeholder="12 Church Road, Ibadan" />
            </Field>
            <Field label="Locked" className="sm:col-span-2">
              <Input disabled defaultValue="Read-only value" />
            </Field>
          </div>
          <div className="mt-4 space-y-2.5">
            <Checkbox
              label="Always attends prep online"
              hint="Exempt from the free Thursday allowance"
              defaultChecked
            />
            <Checkbox label="Acknowledge duplicate warnings" />
            <Checkbox label="Unavailable option" disabled />
          </div>
        </Section>

        <Section title="Search, tabs, pagination">
          <div className="space-y-4">
            <SearchInput value={search} onChange={setSearch} placeholder="Search students" />
            <p className="text-xs text-slate-500">
              Debounced value: {search === '' ? '—' : search}
            </p>
            <Tabs
              label="Class view"
              items={[
                { value: 'roster', label: 'Roster', count: 14 },
                { value: 'visitors', label: 'Visitors', count: 2 },
              ]}
              value={tab}
              onChange={setTab}
            />
            <Pagination total={155} pageSize={25} offset={offset} onOffsetChange={setOffset} />
          </div>
        </Section>

        <Section title="Badges and avatars">
          <div className="flex flex-wrap items-center gap-2">
            <Badge>Unrecorded</Badge>
            <Badge tone="primary">Quarter 1</Badge>
            <Badge tone="success">Present</Badge>
            <Badge tone="warning">Late</Badge>
            <Badge tone="danger">Absent</Badge>
            <Avatar fullName="Adebayo Okafor" />
            <Avatar fullName="Titilayo Aluko" size="sm" />
          </div>
        </Section>

        <Section title="Table">
          <Table caption="Sample class roster">
            <TableHead>
              <TableRow>
                <TableHeaderCell isPinned>Student</TableHeaderCell>
                <TableHeaderCell>Code</TableHeaderCell>
                <TableHeaderCell>Attendance</TableHeaderCell>
                <TableHeaderCell className="text-right">Total</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {[
                { name: 'Adebayo Okafor', code: 'SBS-2026-ADT-0001', status: 'Present', score: 46 },
                { name: 'Funmilayo Eze', code: 'SBS-2026-ADT-0002', status: 'Late', score: 28 },
                { name: 'Chidi Balogun', code: 'SBS-2026-ADT-0003', status: 'Absent', score: 0 },
              ].map((row) => (
                <TableRow key={row.code}>
                  <TableCell isPinned className="font-medium text-slate-900">
                    {row.name}
                  </TableCell>
                  <TableCell className="text-slate-500">{row.code}</TableCell>
                  <TableCell>
                    <Badge
                      tone={
                        row.status === 'Present'
                          ? 'success'
                          : row.status === 'Late'
                            ? 'warning'
                            : 'danger'
                      }
                    >
                      {row.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right font-semibold">{row.score}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>

        <Section title="Cards">
          <Card>
            <CardHeader
              title="Adults A"
              subtitle="14 students · Quarter 1, week 6"
              action={<Badge tone="primary">Active</Badge>}
            />
            <CardBody>
              <p className="text-sm text-slate-600">
                Card header, body and footer composed together.
              </p>
            </CardBody>
            <CardFooter>
              <Button variant="outline" size="sm">
                Cancel
              </Button>
              <Button size="sm">Open register</Button>
            </CardFooter>
          </Card>
        </Section>

        <Section title="Feedback states">
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <Spinner />
              <span className="text-sm text-slate-500">Loading</span>
            </div>
            <div className="space-y-2">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-11 w-full" />
            </div>
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title="No students enrolled"
              description="Import a class list or add students one at a time."
              action={
                <Button size="sm">
                  <UserPlus aria-hidden className="h-4 w-4" />
                  Add student
                </Button>
              }
            />
            <ToastDemo />
          </div>
        </Section>

        <Section title="Modal">
          <Button variant="outline" onClick={() => setModalOpen(true)}>
            Open modal
          </Button>
          <Modal
            isOpen={isModalOpen}
            onClose={() => setModalOpen(false)}
            title="Remove student from class"
            description="Past register entries are preserved."
            footer={
              <>
                <Button variant="outline" size="sm" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
                <Button variant="dangerSolid" size="sm" onClick={() => setModalOpen(false)}>
                  Remove
                </Button>
              </>
            }
          >
            <Field label="Reason" required>
              <Textarea placeholder="Moved to the Youths category" />
            </Field>
          </Modal>
        </Section>
      </main>
    </ToastProvider>
  );
}
