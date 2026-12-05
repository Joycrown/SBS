'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Coins, Download, FileBarChart, Mic, Trophy, UserPlus, UserX, Users } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Select,
  Skeleton,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui';
import { useSession } from '@/components/layout/SessionProvider';
import { getRepository } from '@/lib/data/provider';
import { loadFailureMessage } from '@/lib/utils/errorMessage';
import type {
  ClassWithContext,
  FrequentAbsenceRow,
  OfferingSummaryRow,
  QuarterReportRow,
  ScoreRanking,
  VisitorByClassRow,
  WorkforceReportRow,
} from '@/lib/data/repository';
import type { Category, Quarter, SchoolYear, Uuid } from '@/lib/data/types';
import { ABSENCE_CONCERN_THRESHOLD } from '@/lib/domain/absence';
import { formatDateShort } from '@/lib/domain/calendar';
import { TODAY } from '@/lib/domain/clock';
import { formatNaira } from '@/lib/domain/register';
import { MAX_SESSION_SCORE } from '@/lib/domain/scoring';
import { downloadCsv, toCsv } from '@/lib/utils/csvExport';

type Report = 'year' | 'rankings' | 'absences' | 'visitors' | 'offering' | 'workforce';

/**
 * Each report in plain words: its name, and one sentence on what it shows. Most used first.
 *
 * The sentence sits above the filters, so whoever opens a report knows what they are looking at
 * before reading a single number.
 */
const REPORTS: Record<Report, { label: string; about: string }> = {
  year: {
    label: 'Year overview',
    about: 'How each quarter of the school year has gone, for the whole school.',
  },
  rankings: {
    label: 'Top students',
    about:
      'Students ranked by their total score, for prizes. Choose a category or a class to rank within it.',
  },
  absences: {
    label: 'Absent students',
    about: `Students who have missed more than ${ABSENCE_CONCERN_THRESHOLD} Sundays, so someone can check on them.`,
  },
  visitors: {
    label: 'Visitors',
    about: 'Visitors each class has received, and how many have joined as students.',
  },
  offering: {
    label: 'Offering',
    about: 'The offering each class has recorded.',
  },
  workforce: {
    label: 'Workforce',
    about: 'How often each worker came to Thursday prep and to Sunday teaching.',
  },
};

const REPORT_ORDER: readonly Report[] = [
  'year',
  'rankings',
  'absences',
  'visitors',
  'offering',
  'workforce',
];

interface LoadedState {
  yearId: Uuid;
  quarters: Quarter[];
  categories: Category[];
  classes: ClassWithContext[];
  rankings: ScoreRanking[];
  offering: OfferingSummaryRow[];
  byQuarter: QuarterReportRow[];
  absences: FrequentAbsenceRow[];
  workforce: WorkforceReportRow[];
  visitors: VisitorByClassRow[];
}

/** A quarter whose first Sunday is still ahead: nothing in it can have been recorded. */
function hasNotStarted(quarter: Quarter): boolean {
  return quarter.startsOn > TODAY;
}

export function ReportsScreen() {
  const repository = useMemo(() => getRepository(), []);
  const { session } = useSession();

  const [years, setYears] = useState<SchoolYear[]>([]);
  // Opens on the year the shell already holds, so the reports can load without waiting for the list
  // of years, which only the year picker needs.
  const [yearId, setYearId] = useState(() => session?.schoolYearId ?? '');
  const [state, setState] = useState<LoadedState | null>(null);
  const [report, setReport] = useState<Report>('year');
  /*
   * Opens on the whole year rather than the current quarter. A quarter that has just begun has
   * nothing in it for its first week, and an empty report on arrival reads as a broken one.
   */
  const [quarterId, setQuarterId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [classId, setClassId] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);

  // The year list is fixed for the session, so it is fetched once rather than with every filter.
  useEffect(() => {
    void (async () => {
      try {
        const [all, active] = await Promise.all([
          repository.listSchoolYears(),
          repository.getActiveSchoolYear(),
        ]);

        setYears(all);
        // Opens on the current year, which is what an administrator almost always wants.
        setYearId((current) => (current === '' ? (active?.id ?? all[0]?.id ?? '') : current));
      } catch (error) {
        setLoadError(loadFailureMessage(error, 'school years'));
      }
    })();
  }, [repository]);

  const load = useCallback(async () => {
    if (yearId === '') return;

    setLoadError(null);
    try {
      const scope = classId !== '' ? { classId } : categoryId !== '' ? { categoryId } : {};
      const quarter = quarterId === '' ? undefined : quarterId;

      // All at once. The pick lists used to be read first and the reports only after them, though
      // no report uses them.
      const [
        quarters,
        categories,
        classes,
        rankings,
        offering,
        byQuarter,
        absences,
        workforce,
        visitors,
      ] = await Promise.all([
        repository.listQuarters(yearId),
        repository.listCategories(),
        repository.listClasses(yearId),
        repository.listScoreRankings({ ...scope, schoolYearId: yearId }, quarter),
        repository.listOfferingSummary(yearId, quarter),
        repository.listQuarterReport(yearId),
        repository.listFrequentAbsences(yearId, quarter),
        repository.listWorkforceReport(yearId, quarter),
        repository.listVisitorsByClass(yearId, quarter),
      ]);

      setState({
        yearId,
        quarters,
        categories,
        classes,
        rankings,
        offering,
        byQuarter,
        absences,
        workforce,
        visitors,
      });
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'reports'));
    }
  }, [repository, yearId, quarterId, categoryId, classId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<FileBarChart className="h-5 w-5" />}
          title="Could not load reports"
          description={loadError}
          action={<Button onClick={() => void load()}>Try again</Button>}
        />
      </Card>
    );
  }

  if (state === null) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  // The shell's year until the list of years arrives, which is the one the screen opens on.
  const shellYear = session?.year ?? null;
  const yearLabel =
    years.find((entry) => entry.id === state.yearId)?.label ??
    (shellYear !== null && shellYear.id === state.yearId ? shellYear.label : '');
  // Only this year's classes have open enrolments to count; a past year's have all ended.
  const isActiveYear = state.yearId === session?.schoolYearId;

  const visibleClasses =
    categoryId === ''
      ? state.classes
      : state.classes.filter((entry) => entry.class.categoryId === categoryId);
  const chosenClass = state.classes.find((entry) => entry.class.id === classId) ?? null;
  const chosenCategory = state.categories.find((entry) => entry.id === categoryId) ?? null;
  const chosenQuarter = state.quarters.find((entry) => entry.id === quarterId) ?? null;

  /** What the figures cover, in words: "Quarter 1, 2026/2027" or "2026/2027, whole year". */
  const period =
    chosenQuarter === null ? `${yearLabel}, whole year` : `${chosenQuarter.label}, ${yearLabel}`;
  /** Said in an empty report, after "nothing recorded". */
  const inPeriod = chosenQuarter === null ? 'this year' : `in ${chosenQuarter.label}`;

  const offeringRows = state.offering.filter((row) => row.total > 0);
  const offeringTotal = offeringRows.reduce((sum, row) => sum + row.total, 0);

  function chooseYear(next: Uuid): void {
    // A quarter and a class each belong to one year, so neither can stay chosen across a change.
    setYearId(next);
    setQuarterId('');
    setCategoryId('');
    setClassId('');
  }

  function exportRankings(rankings: readonly ScoreRanking[]): void {
    downloadCsv(
      toCsv(
        ['rank', 'student_code', 'full_name', 'class', 'sessions', 'total_score', 'average'],
        rankings.map((row) => [
          String(row.rank),
          row.student.studentCode,
          row.student.fullName,
          row.className,
          String(row.sessionsRecorded),
          String(row.totalScore),
          row.averageScore.toFixed(1),
        ]),
      ),
      'sbs-top-students.csv',
    );
  }

  function exportVisitors(rows: readonly VisitorByClassRow[]): void {
    downloadCsv(
      toCsv(
        ['class', 'category', 'quarter', 'visitors_received', 'visitors_enrolled', 'to_follow_up'],
        rows.map((row) => [
          row.className,
          row.categoryName,
          row.quarterLabel,
          String(row.received),
          String(row.enrolled),
          String(row.awaitingConversion),
        ]),
      ),
      'sbs-visitors-by-class.csv',
    );
  }

  function exportByQuarter(rows: readonly QuarterReportRow[]): void {
    downloadCsv(
      toCsv(
        [
          'quarter',
          'sundays_held',
          'students_registered',
          'visitors_enrolled',
          'total_students',
          'visitors',
          `students_missing_over_${ABSENCE_CONCERN_THRESHOLD}`,
        ],
        rows.map((row) => [
          row.quarter.label,
          String(row.sundaysHeld),
          String(row.studentsRegistered),
          String(row.visitorsEnrolled),
          String(row.studentsEnrolled),
          String(row.visitorsPresent),
          String(row.studentsFrequentlyAbsent),
        ]),
      ),
      `sbs-${yearLabel === '' ? 'year' : yearLabel.replace('/', '-')}-overview.csv`,
    );
  }

  function exportAbsences(rows: readonly FrequentAbsenceRow[]): void {
    downloadCsv(
      toCsv(
        ['student_code', 'full_name', 'class', 'sundays_missed', 'sundays_held'],
        rows.map((row) => [
          row.student.studentCode,
          row.student.fullName,
          row.className,
          String(row.absences),
          String(row.sundaysHeld),
        ]),
      ),
      'sbs-absent-students.csv',
    );
  }

  function exportWorkforce(rows: readonly WorkforceReportRow[]): void {
    downloadCsv(
      toCsv(
        [
          'full_name',
          'class',
          'always_remote',
          'prep_attended',
          'prep_held',
          'sundays_attended',
          'sundays_recorded',
        ],
        rows.map((row) => [
          row.profile.fullName,
          row.className ?? '',
          row.isAlwaysRemote ? 'yes' : 'no',
          String(row.prepAttended),
          String(row.prepHeld),
          String(row.sundaysAttended),
          String(row.sundaysHeld),
        ]),
      ),
      'sbs-workforce-attendance.csv',
    );
  }

  function exportOffering(offering: readonly OfferingSummaryRow[]): void {
    downloadCsv(
      toCsv(
        ['class', 'category', 'sundays_recorded', 'total_naira'],
        offering.map((row) => [
          row.className,
          row.categoryName,
          String(row.sundays),
          row.total.toFixed(2),
        ]),
      ),
      'sbs-offering.csv',
    );
  }

  return (
    <div className="space-y-3">
      <Card className="px-2">
        <Tabs
          label="Choose a report"
          items={REPORT_ORDER.map((value) => ({ value, label: REPORTS[value].label }))}
          value={report}
          onChange={setReport}
        />
      </Card>

      {/* What this report is, then only the filters it actually uses. */}
      <Card className="p-4">
        <p className="text-sm text-slate-600">{REPORTS[report].about}</p>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="School year">
            <Select value={yearId} onChange={(event) => chooseYear(event.target.value)}>
              {years.length === 0 && yearLabel !== '' ? (
                <option value={state.yearId}>{yearLabel}</option>
              ) : null}
              {years.map((year) => (
                <option key={year.id} value={year.id}>
                  {year.label}
                  {year.status === 'active' ? ' (current)' : ''}
                </option>
              ))}
            </Select>
          </Field>

          {report === 'year' ? null : (
            <Field label="Period">
              <Select value={quarterId} onChange={(event) => setQuarterId(event.target.value)}>
                <option value="">Whole year</option>
                {/* A quarter that has not begun can hold nothing, so it cannot be chosen. */}
                {state.quarters.map((quarter) => (
                  <option key={quarter.id} value={quarter.id} disabled={hasNotStarted(quarter)}>
                    {quarter.label}
                    {hasNotStarted(quarter)
                      ? ` · starts ${formatDateShort(quarter.startsOn)}`
                      : quarter.endsOn >= TODAY
                        ? ' (now)'
                        : ''}
                  </option>
                ))}
              </Select>
            </Field>
          )}

          {report === 'rankings' ? (
            <>
              <Field label="Category">
                <Select
                  value={categoryId}
                  onChange={(event) => {
                    setCategoryId(event.target.value);
                    setClassId('');
                  }}
                >
                  <option value="">All categories</option>
                  {state.categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Class">
                <Select value={classId} onChange={(event) => setClassId(event.target.value)}>
                  <option value="">All classes</option>
                  {visibleClasses.map((entry) => (
                    <option key={entry.class.id} value={entry.class.id}>
                      {entry.class.name}
                      {isActiveYear && entry.enrolledCount === 0 ? ' (no students)' : ''}
                    </option>
                  ))}
                </Select>
              </Field>
            </>
          ) : null}
        </div>
      </Card>

      {report === 'year' ? (
        <ReportCard
          title="Year overview"
          subtitle={yearLabel}
          onDownload={() => exportByQuarter(state.byQuarter)}
          canDownload={state.byQuarter.length > 0}
          footnote={`Total students is students registered plus visitors enrolled. Visitors counts each guest once, however many Sundays they came. “Absent often” counts students who missed more than ${ABSENCE_CONCERN_THRESHOLD} Sundays in that quarter.`}
        >
          {state.byQuarter.length === 0 ? (
            <EmptyState
              icon={<FileBarChart className="h-5 w-5" />}
              title="No quarters yet"
              description="This school year has no quarters set up."
            />
          ) : (
            <Table caption="Each quarter of the year">
              <TableHead>
                <TableRow>
                  <TableHeaderCell isPinned>Quarter</TableHeaderCell>
                  <TableHeaderCell>Sundays held</TableHeaderCell>
                  <TableHeaderCell>Students registered</TableHeaderCell>
                  <TableHeaderCell>Visitors enrolled</TableHeaderCell>
                  <TableHeaderCell>Total students</TableHeaderCell>
                  <TableHeaderCell>Visitors</TableHeaderCell>
                  <TableHeaderCell className="text-right">Absent often</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {state.byQuarter.map((row) => (
                  <TableRow key={row.quarter.id}>
                    <TableCell isPinned className="whitespace-nowrap font-medium">
                      {row.quarter.label}
                    </TableCell>
                    {/* A row of zeros reads as a quarter nobody came to. Say what it is instead. */}
                    {hasNotStarted(row.quarter) ? (
                      <TableCell colSpan={6} className="text-slate-400">
                        Not started yet · begins {formatDateShort(row.quarter.startsOn)}
                      </TableCell>
                    ) : (
                      <>
                        <TableCell>{row.sundaysHeld}</TableCell>
                        <TableCell>{row.studentsRegistered}</TableCell>
                        <TableCell>
                          <Count value={row.visitorsEnrolled} tone="success" />
                        </TableCell>
                        <TableCell className="font-semibold text-slate-900">
                          {row.studentsEnrolled}
                        </TableCell>
                        <TableCell>{row.visitorsPresent}</TableCell>
                        <TableCell className="text-right">
                          <Count value={row.studentsFrequentlyAbsent} tone="warning" />
                        </TableCell>
                      </>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </ReportCard>
      ) : null}

      {report === 'rankings' ? (
        <ReportCard
          title="Top students"
          subtitle={`${chosenClass?.class.name ?? chosenCategory?.name ?? 'All classes'} · ${period}`}
          onDownload={() => exportRankings(state.rankings)}
          canDownload={state.rankings.length > 0}
          footnote={`Total adds up every Sunday's marks. Average is per Sunday, out of ${MAX_SESSION_SCORE}. Students on the same total share a place.`}
        >
          {state.rankings.length === 0 ? (
            <EmptyState
              icon={<Trophy className="h-5 w-5" />}
              title="Nobody to rank"
              description={
                chosenClass !== null && isActiveYear && chosenClass.enrolledCount === 0
                  ? `${chosenClass.class.name} has no students yet. Choose another class.`
                  : `No students in this selection have marks ${inPeriod} yet.`
              }
            />
          ) : (
            <Table caption="Students ranked by total score">
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Place</TableHeaderCell>
                  <TableHeaderCell isPinned>Student</TableHeaderCell>
                  <TableHeaderCell>Class</TableHeaderCell>
                  <TableHeaderCell>Sundays</TableHeaderCell>
                  <TableHeaderCell className="text-right">Total</TableHeaderCell>
                  <TableHeaderCell className="text-right">Average</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {state.rankings.slice(0, 60).map((row) => (
                  <TableRow key={row.student.id}>
                    <TableCell className="whitespace-nowrap font-semibold">
                      {row.rank}
                      {row.isTied ? (
                        <span className="ml-1 text-xs font-normal text-amber-600">tied</span>
                      ) : null}
                    </TableCell>
                    <TableCell isPinned className="whitespace-nowrap font-medium text-slate-900">
                      {row.student.fullName}
                    </TableCell>
                    <TableCell className="text-slate-500">{row.className}</TableCell>
                    <TableCell>{row.sessionsRecorded}</TableCell>
                    <TableCell className="text-right font-semibold text-primary">
                      {row.totalScore}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right text-slate-600">
                      {row.averageScore.toFixed(1)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </ReportCard>
      ) : null}

      {report === 'absences' ? (
        <ReportCard
          title="Absent students"
          subtitle={period}
          onDownload={() => exportAbsences(state.absences)}
          canDownload={state.absences.length > 0}
          footnote="“8 of 13” means missed 8 of the 13 Sundays held. A Sunday nobody marked is not counted against a student."
        >
          {state.absences.length === 0 ? (
            <EmptyState
              icon={<UserX className="h-5 w-5" />}
              title="Nobody to check on"
              description={`No student has missed more than ${ABSENCE_CONCERN_THRESHOLD} Sundays ${inPeriod}.`}
            />
          ) : (
            <Table caption="Students who have missed many Sundays">
              <TableHead>
                <TableRow>
                  <TableHeaderCell isPinned>Student</TableHeaderCell>
                  <TableHeaderCell>Class</TableHeaderCell>
                  <TableHeaderCell className="text-right">Sundays missed</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {state.absences.map((row) => (
                  <TableRow key={row.student.id}>
                    <TableCell isPinned>
                      <Link
                        href={`/admin/students/${row.student.id}` as `/admin/students/${string}`}
                        className="font-medium text-primary hover:underline"
                      >
                        {row.student.fullName}
                      </Link>
                    </TableCell>
                    <TableCell className="text-slate-500">{row.className}</TableCell>
                    <TableCell className="whitespace-nowrap text-right font-semibold">
                      {row.absences}
                      {row.sundaysHeld === 0 ? null : (
                        <span className="text-xs font-normal text-slate-400">
                          {' '}
                          of {row.sundaysHeld}
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </ReportCard>
      ) : null}

      {report === 'visitors' ? (
        <ReportCard
          title="Visitors"
          subtitle={period}
          onDownload={() => exportVisitors(state.visitors)}
          canDownload={state.visitors.length > 0}
          footnote="“Ready to enrol” counts visitors who have come 3 or more times and have not joined yet — worth inviting."
        >
          {state.visitors.length === 0 ? (
            <EmptyState
              icon={<UserPlus className="h-5 w-5" />}
              title="No visitors"
              description={`No class has recorded a visitor ${inPeriod}.`}
            />
          ) : (
            <Table caption="Visitors received and joined, by class">
              <TableHead>
                <TableRow>
                  <TableHeaderCell isPinned>Class</TableHeaderCell>
                  {chosenQuarter === null ? <TableHeaderCell>Quarter</TableHeaderCell> : null}
                  <TableHeaderCell>Visitors</TableHeaderCell>
                  <TableHeaderCell>Joined</TableHeaderCell>
                  <TableHeaderCell className="text-right">Ready to enrol</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {state.visitors.map((row) => (
                  <TableRow key={`${row.classId}-${row.quarterId}`}>
                    <TableCell isPinned className="whitespace-nowrap font-medium">
                      {row.className}
                      <span className="ml-1.5 text-xs font-normal text-slate-400">
                        {row.categoryName}
                      </span>
                    </TableCell>
                    {chosenQuarter === null ? (
                      <TableCell className="whitespace-nowrap text-slate-500">
                        {row.quarterLabel}
                      </TableCell>
                    ) : null}
                    <TableCell>{row.received}</TableCell>
                    <TableCell>
                      <Count value={row.enrolled} tone="success" />
                    </TableCell>
                    <TableCell className="text-right">
                      <Count value={row.awaitingConversion} tone="warning" />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </ReportCard>
      ) : null}

      {report === 'offering' ? (
        <ReportCard
          title={`Offering · ${formatNaira(offeringTotal)}`}
          subtitle={period}
          onDownload={() => exportOffering(offeringRows)}
          canDownload={offeringRows.length > 0}
          footnote="Classes with no offering recorded are not listed."
        >
          {offeringRows.length === 0 ? (
            <EmptyState
              icon={<Coins className="h-5 w-5" />}
              title="No offering yet"
              description={`No class has recorded an offering ${inPeriod}.`}
            />
          ) : (
            <Table caption="Offering by class">
              <TableHead>
                <TableRow>
                  <TableHeaderCell isPinned>Class</TableHeaderCell>
                  <TableHeaderCell>Category</TableHeaderCell>
                  <TableHeaderCell>Sundays</TableHeaderCell>
                  <TableHeaderCell className="text-right">Total</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {offeringRows.map((row) => (
                  <TableRow key={row.className}>
                    <TableCell isPinned className="whitespace-nowrap font-medium text-slate-900">
                      {row.className}
                    </TableCell>
                    <TableCell className="text-slate-500">{row.categoryName}</TableCell>
                    <TableCell>{row.sundays}</TableCell>
                    <TableCell className="whitespace-nowrap text-right font-semibold text-primary">
                      {formatNaira(row.total)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </ReportCard>
      ) : null}

      {report === 'workforce' ? (
        <ReportCard
          title="Workforce"
          subtitle={period}
          onDownload={() => exportWorkforce(state.workforce)}
          canDownload={state.workforce.length > 0}
          footnote="“6/8” means came 6 of the 8 times. Amber means under half. The microphone marks someone who attends prep online every week."
        >
          {state.workforce.length === 0 ? (
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title="No workforce yet"
              description="Add workforce members to see their attendance."
            />
          ) : (
            <Table caption="Workforce attendance at Thursday prep and on Sunday">
              <TableHead>
                <TableRow>
                  <TableHeaderCell isPinned>Name</TableHeaderCell>
                  <TableHeaderCell>Class</TableHeaderCell>
                  <TableHeaderCell>Thursday prep</TableHeaderCell>
                  <TableHeaderCell className="text-right">Sunday</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {state.workforce.map((row) => (
                  <TableRow key={row.profile.id}>
                    <TableCell isPinned>
                      <span className="flex items-center gap-1.5 whitespace-nowrap font-medium">
                        {row.profile.fullName}
                        {row.isAlwaysRemote ? (
                          <Mic
                            aria-label="Attends prep online every week"
                            className="h-3.5 w-3.5 text-primary"
                          />
                        ) : null}
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-slate-500">
                      {row.className ?? <span className="text-slate-400">No class</span>}
                    </TableCell>
                    <TableCell>
                      <Ratio attended={row.prepAttended} held={row.prepHeld} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Ratio attended={row.sundaysAttended} held={row.sundaysHeld} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </ReportCard>
      ) : null}
    </div>
  );
}

/**
 * One report: its title, what period it covers, a download, the table, and a line under it saying
 * how to read anything that is not obvious. The same frame for all six, so moving between them only
 * changes the numbers.
 */
function ReportCard({
  title,
  subtitle,
  onDownload,
  canDownload,
  footnote,
  children,
}: {
  title: string;
  subtitle: string;
  onDownload: () => void;
  canDownload: boolean;
  footnote: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="overflow-hidden">
      <CardHeader
        title={title}
        subtitle={subtitle}
        action={
          <Button variant="outline" size="sm" onClick={onDownload} disabled={!canDownload}>
            <Download aria-hidden className="h-4 w-4" />
            Download
          </Button>
        }
      />
      {children}
      <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">{footnote}</p>
    </Card>
  );
}

/** A count that only matters when it is not zero: a dash for none, a coloured badge otherwise. */
function Count({ value, tone }: { value: number; tone: 'success' | 'warning' }) {
  if (value === 0) return <span className="text-slate-400">—</span>;
  return <Badge tone={tone}>{value}</Badge>;
}

/**
 * Attendance as a fraction rather than a percentage: "2/3" is honest about a small sample, where
 * "67%" reads as a settled record when only three Thursdays have been held.
 */
function Ratio({ attended, held }: { attended: number; held: number }) {
  if (held === 0) return <span className="text-slate-400">—</span>;

  const rate = attended / held;

  return (
    <span className="tabular-nums">
      <span className={rate < 0.5 ? 'font-semibold text-amber-700' : 'text-slate-900'}>
        {attended}
      </span>
      <span className="text-slate-400">/{held}</span>
    </span>
  );
}
