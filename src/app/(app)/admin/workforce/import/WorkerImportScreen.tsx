'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  MailWarning,
  Send,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  useToast,
} from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import { describeSendGap, sendInvitations } from '@/lib/email/client';
import { saveFailureMessage } from '@/lib/utils/errorMessage';
import type { InvitationRow } from '@/lib/data/repository';
import type { Profile } from '@/lib/data/types';
import {
  validateWorkerCsv,
  workerCsvTemplate,
  WORKER_COLUMNS,
  WORKER_COLUMN_NOTES,
  WORKER_EXAMPLE_ROW,
  type WorkerImportReport,
} from '@/lib/domain/workerImport';

type Stage = 'choose' | 'report' | 'done';

export function WorkerImportScreen() {
  const repository = useMemo(() => getRepository(), []);
  const { notify } = useToast();

  const [stage, setStage] = useState<Stage>('choose');
  const [fileName, setFileName] = useState('');
  const [report, setReport] = useState<WorkerImportReport | null>(null);
  const [created, setCreated] = useState<Profile[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [isImporting, setImporting] = useState(false);
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);

  const loadInvitations = useCallback(async () => {
    setInvitations(await repository.listInvitations());
  }, [repository]);

  useEffect(() => {
    void loadInvitations();
  }, [loadInvitations]);

  async function handleFile(file: File): Promise<void> {
    setFailure(null);
    setFileName(file.name);

    // Phones already in use come from the real workforce, so the report flags a clash before the
    // import is attempted rather than after the database refuses the whole file. The classes go in
    // too, so a class named in the file is resolved to an id or reported as a typo.
    const year = await repository.getActiveSchoolYear();
    const [text, rows, classes] = await Promise.all([
      file.text(),
      year === null ? Promise.resolve([]) : repository.listWorkforceRows(year.id),
      year === null ? Promise.resolve([]) : repository.listClasses(year.id),
    ]);

    setReport(
      validateWorkerCsv(
        text,
        rows.map((row) => row.profile.phone),
        classes.map((entry) => ({ id: entry.class.id, name: entry.class.name })),
      ),
    );
    setStage('report');
  }

  function reset(): void {
    setStage('choose');
    setReport(null);
    setFileName('');
    setCreated([]);
    setFailure(null);
  }

  if (stage === 'done') {
    return (
      <div className="space-y-3">
        <Card>
          <div className="p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success-subtle text-success">
              <CheckCircle2 aria-hidden className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-semibold text-slate-900">
              {created.length} {created.length === 1 ? 'worker' : 'workers'} imported
            </p>
            <p className="mt-1 text-sm text-slate-500">
              An invitation is queued for each. They claim their account with the emailed link, then
              sign in with their phone number.
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <Button variant="outline" onClick={reset}>
                Import another file
              </Button>
              <Link
                href="/admin/workforce"
                className="inline-flex min-h-11 items-center rounded-xl bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                View workforce
              </Link>
            </div>
          </div>
        </Card>

        <InvitationList rows={invitations} onResend={resend} />
      </div>
    );
  }

  async function resend(row: InvitationRow): Promise<void> {
    try {
      // Refreshing the token is only half of it; without the letter nothing reaches them.
      await repository.resendInvitation(row.invitation.id);
      const gap = describeSendGap(await sendInvitations([row.profile.id]));

      notify(
        gap === null ? 'success' : 'error',
        gap === null ? `Invitation resent to ${row.profile.fullName}` : gap,
      );
      await loadInvitations();
    } catch (error) {
      notify('error', saveFailureMessage(error, 'resend that invitation'));
    }
  }

  if (stage === 'report' && report !== null) {
    const hasErrors = report.errors.length > 0 || report.missingColumns.length > 0;
    const canImport = !hasErrors && report.valid.length > 0;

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
          </div>

          {hasErrors ? (
            <p className="mt-3 flex items-start gap-1.5 text-sm text-danger">
              <XCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
              Nothing will be imported until every row is valid. A repeated phone number is an
              error, not a warning, because phone is the login.
            </p>
          ) : null}
        </Card>

        {report.missingColumns.length > 0 ? (
          <Card className="p-4">
            <p className="text-sm font-semibold text-danger">Missing required columns</p>
            <p className="mt-1 text-sm text-slate-600">
              Add {report.missingColumns.join(', ')} and upload again.
            </p>
          </Card>
        ) : null}

        {report.errors.length > 0 ? (
          <Card className="overflow-hidden">
            <CardHeader title="Errors" subtitle="Every row must be valid before importing" />
            <Table caption="Worker import errors">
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
          </Card>
        ) : null}

        {failure === null ? null : (
          <Card className="p-4">
            <p className="text-sm text-danger">{failure}</p>
          </Card>
        )}

        <Card className="p-4">
          <p className="text-sm text-slate-600">
            {canImport
              ? `${report.valid.length} ${report.valid.length === 1 ? 'worker' : 'workers'} will be created, each with an invitation queued.`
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
                .importWorkers(report.valid)
                .then((outcome) => {
                  // Listed rather than counted: the person has to find these rows in their file,
                  // and both fields are reported together so the file is fixed in one pass.
                  const clashes = [
                    outcome.duplicatePhones.length === 0
                      ? null
                      : `phone numbers already in use: ${outcome.duplicatePhones.join(', ')}`,
                    outcome.duplicateEmails.length === 0
                      ? null
                      : `email addresses already in use: ${outcome.duplicateEmails.join(', ')}`,
                  ].filter((entry): entry is string => entry !== null);

                  if (clashes.length > 0) {
                    setFailure(
                      `Nothing was imported. Fix these first — ${clashes.join('; and ')}.`,
                    );
                    return;
                  }
                  setCreated(outcome.created);
                  setStage('done');

                  return sendInvitations(outcome.created.map((profile) => profile.id))
                    .then((result) => {
                      const gap = describeSendGap(result);
                      notify(
                        gap === null ? 'success' : 'info',
                        gap === null
                          ? `${outcome.created.length} workers imported and invited`
                          : `${outcome.created.length} workers imported. ${gap}`,
                      );
                    })
                    .then(() => loadInvitations());
                })
                .catch((error: unknown) =>
                  setFailure(saveFailureMessage(error, 'import that file')),
                )
                .finally(() => setImporting(false));
            }}
          >
            {`Import ${report.valid.length} ${report.valid.length === 1 ? 'worker' : 'workers'}`}
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Card>
        {/* The template download lives beside the column list below, where it is useful, rather
            than in the header where it competed with the drop zone and was easy to miss. */}
        <CardHeader title="Import workforce" subtitle="Super Admin only · all or nothing" />
        <div className="p-4">
          <label
            htmlFor="worker-csv"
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
              Phone and email are required for every worker
            </span>
            <input
              id="worker-csv"
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file !== undefined) void handleFile(file);
              }}
            />
          </label>

          {/*
           * The format, stated on the page rather than only inside the downloaded file. Someone who
           * already has a spreadsheet needs to know the columns without fetching a template first,
           * and a wrong header is the commonest reason an import fails.
           */}
          <div className="mt-4 rounded-xl bg-slate-50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="label-micro">Columns, in this order</p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => download(workerCsvTemplate(), 'sbs-workforce-template.csv')}
              >
                <Download aria-hidden className="h-3.5 w-3.5" />
                Download template
              </Button>
            </div>

            <p className="mt-2 overflow-x-auto whitespace-nowrap font-mono text-xs text-slate-700">
              {WORKER_COLUMNS.join(',')}
            </p>

            <dl className="mt-3 space-y-1.5">
              {WORKER_COLUMN_NOTES.map(([column, note]) => (
                <div key={column} className="flex gap-2 text-xs">
                  <dt className="w-28 shrink-0 font-mono text-slate-500">{column}</dt>
                  <dd className="min-w-0 text-slate-600">{note}</dd>
                </div>
              ))}
            </dl>

            <p className="mt-3 text-xs text-slate-500">
              Extra columns are ignored, and the header row is required. An example row:
            </p>
            <p className="mt-1 overflow-x-auto whitespace-nowrap font-mono text-xs text-slate-700">
              {WORKER_EXAMPLE_ROW}
            </p>
          </div>
        </div>
      </Card>

      <InvitationList rows={invitations} onResend={resend} />
    </div>
  );
}

function InvitationList({
  rows,
  onResend,
}: {
  rows: readonly InvitationRow[];
  onResend: (row: InvitationRow) => Promise<void>;
}) {
  const outstanding = rows.filter((row) => row.invitation.status !== 'claimed');

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Invitations"
        subtitle={
          outstanding.length === 0
            ? 'Every account has been claimed'
            : `${outstanding.length} outstanding`
        }
      />
      {rows.length === 0 ? (
        <EmptyState
          icon={<MailWarning className="h-5 w-5" />}
          title="No invitations yet"
          description="Import workers to queue their invitations."
        />
      ) : (
        <ul className="divide-y divide-slate-100">
          {rows.slice(0, 15).map((row) => (
            <li
              key={row.invitation.id}
              className="flex items-center justify-between gap-3 px-4 py-2.5"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900">
                  {row.profile.fullName}
                </p>
                <p className="truncate text-xs text-slate-400">{row.profile.email}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Badge
                  tone={
                    row.invitation.status === 'claimed'
                      ? 'success'
                      : row.invitation.status === 'expired'
                        ? 'danger'
                        : 'warning'
                  }
                >
                  {row.invitation.status}
                </Badge>
                {row.invitation.status === 'claimed' ? null : (
                  <Button variant="outline" size="sm" onClick={() => void onResend(row)}>
                    <Send aria-hidden className="h-3.5 w-3.5" />
                    Resend
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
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
