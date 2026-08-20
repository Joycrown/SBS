'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  useToast,
} from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import type { Student } from '@/lib/data/types';
import { csvTemplate, validateStudentCsv, type ImportReport } from '@/lib/domain/studentImport';

type Stage = 'choose' | 'report' | 'done';

export function ImportScreen() {
  const repository = useMemo(() => getRepository(), []);
  const { notify } = useToast();
  const fileInput = useRef<HTMLInputElement>(null);

  const [stage, setStage] = useState<Stage>('choose');
  const [fileName, setFileName] = useState('');
  const [report, setReport] = useState<ImportReport | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [isImporting, setImporting] = useState(false);
  const [created, setCreated] = useState<Student[]>([]);
  const [failure, setFailure] = useState<string | null>(null);

  async function handleFile(file: File): Promise<void> {
    setFailure(null);
    setAcknowledged(false);
    setFileName(file.name);

    const text = await file.text();
    const existing = await repository.listExistingForDuplicateCheck();

    setReport(validateStudentCsv(text, existing));
    setStage('report');
  }

  function reset(): void {
    setStage('choose');
    setReport(null);
    setFileName('');
    setCreated([]);
    setFailure(null);
    setAcknowledged(false);
  }

  if (stage === 'done') {
    return (
      <Card>
        <div className="p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success-subtle text-success">
            <CheckCircle2 aria-hidden className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-900">
            {created.length} {created.length === 1 ? 'student' : 'students'} imported
          </p>
          <p className="mt-1 text-sm text-slate-500">Student codes were issued in order.</p>

          <ul className="mx-auto mt-4 max-w-sm divide-y divide-slate-100 rounded-xl border border-slate-100 text-left">
            {created.slice(0, 8).map((student) => (
              <li key={student.id} className="flex justify-between gap-3 px-3 py-2 text-sm">
                <span className="truncate text-slate-700">{student.fullName}</span>
                <span className="shrink-0 font-mono text-xs text-slate-400">
                  {student.studentCode}
                </span>
              </li>
            ))}
          </ul>
          {created.length > 8 ? (
            <p className="mt-2 text-xs text-slate-400">and {created.length - 8} more</p>
          ) : null}

          <div className="mt-5 flex justify-center gap-2">
            <Button variant="outline" onClick={reset}>
              Import another file
            </Button>
            <Link
              href="/admin/students"
              className="inline-flex min-h-11 items-center rounded-xl bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              View students
            </Link>
          </div>
        </div>
      </Card>
    );
  }

  if (stage === 'report' && report !== null) {
    const hasErrors = report.errors.length > 0 || report.missingColumns.length > 0;
    const needsAcknowledgement = report.duplicates.length > 0;
    const canImport =
      !hasErrors && report.valid.length > 0 && (!needsAcknowledgement || acknowledged);

    return (
      <div className="space-y-3">
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <FileSpreadsheet aria-hidden className="h-5 w-5 shrink-0 text-primary" />
              <p className="truncate text-sm font-semibold text-slate-900">{fileName}</p>
            </div>
            <Button variant="outline" onClick={reset}>
              Choose another file
            </Button>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            <Badge tone="primary">{report.totalRows} rows</Badge>
            <Badge tone="success">{report.valid.length} valid</Badge>
            {report.errors.length > 0 ? (
              <Badge tone="danger">{report.errors.length} errors</Badge>
            ) : null}
            {report.duplicates.length > 0 ? (
              <Badge tone="warning">{report.duplicates.length} possible duplicates</Badge>
            ) : null}
          </div>

          {hasErrors ? (
            <p className="mt-3 flex items-start gap-1.5 text-sm text-danger">
              <XCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
              Nothing will be imported until every row is valid. Fix the file and upload it again.
            </p>
          ) : null}
        </Card>

        {report.missingColumns.length > 0 ? (
          <Card className="p-4">
            <p className="text-sm font-semibold text-danger">Missing required columns</p>
            <p className="mt-1 text-sm text-slate-600">
              Add {report.missingColumns.join(', ')} and upload again. Download the template below
              for the exact headers.
            </p>
          </Card>
        ) : null}

        {report.errors.length > 0 ? (
          <Card className="overflow-hidden">
            <CardHeader title="Errors" subtitle="Every row must be valid before importing" />
            <Table caption="Import errors">
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Row</TableHeaderCell>
                  <TableHeaderCell>Column</TableHeaderCell>
                  <TableHeaderCell>Problem</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {report.errors.slice(0, 50).map((error, index) => (
                  <TableRow key={`${error.lineNumber}-${error.column}-${index}`}>
                    <TableCell className="font-mono text-xs">{error.lineNumber}</TableCell>
                    <TableCell className="font-mono text-xs">{error.column}</TableCell>
                    <TableCell>{error.message}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {report.errors.length > 50 ? (
              <p className="px-4 py-2 text-xs text-slate-400">
                Showing the first 50 of {report.errors.length} errors.
              </p>
            ) : null}
          </Card>
        ) : null}

        {report.duplicates.length > 0 ? (
          <Card className="overflow-hidden">
            <CardHeader
              title="Possible duplicates"
              subtitle="Matched on name, category and date of birth"
            />
            <ul className="divide-y divide-slate-100">
              {report.duplicates.map((duplicate) => (
                <li key={`${duplicate.lineNumber}-${duplicate.fullName}`} className="px-4 py-2.5">
                  <p className="text-sm text-slate-800">
                    Row {duplicate.lineNumber}: {duplicate.fullName}
                  </p>
                  <p className="text-xs text-slate-500">
                    {duplicate.reason === 'within_file'
                      ? `Also appears on row ${duplicate.matchedLine}`
                      : 'Matches a student already enrolled'}
                  </p>
                </li>
              ))}
            </ul>
            <div className="border-t border-slate-100 px-4 py-2">
              <Checkbox
                label="These are different people — import anyway"
                hint="Two members can share a name; only you can judge."
                checked={acknowledged}
                onChange={(event) => setAcknowledged(event.target.checked)}
              />
            </div>
          </Card>
        ) : null}

        {failure !== null ? (
          <Card className="p-4">
            <p className="flex items-start gap-1.5 text-sm text-danger">
              <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
              {failure}
            </p>
          </Card>
        ) : null}

        <Card className="p-4">
          <p className="text-sm text-slate-600">
            {canImport
              ? `${report.valid.length} ${report.valid.length === 1 ? 'student' : 'students'} will be created and enrolled into the classes named in the file.`
              : 'Resolve the problems above to continue.'}
          </p>
          <Button
            className="mt-3"
            fullWidth
            disabled={!canImport}
            isLoading={isImporting}
            onClick={() => {
              setImporting(true);
              setFailure(null);

              void repository
                .importStudents(report.valid)
                .then((outcome) => {
                  if (outcome.unresolvedClasses.length > 0) {
                    setFailure(
                      `No class named ${outcome.unresolvedClasses.join(', ')} exists this year. Nothing was imported.`,
                    );
                    return;
                  }
                  setCreated(outcome.created);
                  setStage('done');
                  notify('success', `${outcome.created.length} students imported`);
                })
                .catch((error: unknown) =>
                  setFailure(error instanceof Error ? error.message : 'Import failed'),
                )
                .finally(() => setImporting(false));
            }}
          >
            {`Import ${report.valid.length} ${report.valid.length === 1 ? 'student' : 'students'}`}
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader
          title="Import students"
          subtitle="Super Admin only · all or nothing"
          action={
            <Button
              variant="outline"
              onClick={() => download(csvTemplate(), 'sbs-student-template.csv')}
            >
              <Download aria-hidden className="h-4 w-4" />
              Template
            </Button>
          }
        />
        <div className="p-4">
          <label
            htmlFor="csv-file"
            className="flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed border-slate-200 px-6 py-10 text-center transition-colors hover:border-primary/40 hover:bg-primary-subtle/40"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const file = event.dataTransfer.files[0];
              if (file !== undefined) void handleFile(file);
            }}
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-subtle text-primary">
              <Upload aria-hidden className="h-5 w-5" />
            </span>
            <span className="mt-3 text-sm font-semibold text-slate-900">
              Drop a CSV here, or choose a file
            </span>
            <span className="mt-1 text-xs text-slate-500">
              Every row is checked before anything is written
            </span>
            <input
              ref={fileInput}
              id="csv-file"
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file !== undefined) void handleFile(file);
              }}
            />
          </label>
        </div>
      </Card>

      <Card className="p-4">
        <p className="label-micro">Required columns</p>
        <p className="mt-1.5 text-sm text-slate-600">
          full_name, gender, category, class. Children and teenagers also need a guardian name and a
          full date of birth.
        </p>
        <p className="mt-2 text-xs text-slate-500">
          Existing students are never updated. Re-uploading a file creates new records, so a
          possible duplicate is flagged for you to judge.
        </p>
      </Card>
    </div>
  );
}

function download(content: string, filename: string): void {
  const blob = new Blob([`﻿${content}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
