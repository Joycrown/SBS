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
import { formatNaira } from '@/lib/domain/register';
import { MAX_SESSION_SCORE } from '@/lib/domain/scoring';
import { downloadCsv, toCsv } from '@/lib/utils/csvExport';

type Report = 'year' | 'rankings' | 'offering' | 'absences' | 'workforce' | 'visitors';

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

export function ReportsScreen() {
  const repository = useMemo(() => getRepository(), []);
  const { session } = useSession();

  const [years, setYears] = useState<SchoolYear[]>([]);
  // Opens on the year the shell already holds, so the reports can load without waiting for the list
  // of years, which only the year picker needs.
  const [yearId, setYearId] = useState(() => session?.schoolYearId ?? '');
  const [state, setState] = useState<LoadedState | null>(null);
  const [report, setReport] = useState<Report>('year');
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

  // A quarter belongs to one year, so changing year cannot keep the old quarter selected.
  useEffect(() => {
    setQuarterId('');
  }, [yearId]);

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
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  const visibleClasses =
    categoryId === ''
      ? state.classes
      : state.classes.filter((entry) => entry.class.categoryId === categoryId);

  const offeringTotal = state.offering.reduce((sum, row) => sum + row.total, 0);

  // The shell's year until the list of years arrives, which is the one the screen opens on.
  const shellYear = session?.year ?? null;
  const yearLabel =
    years.find((entry) => entry.id === state.yearId)?.label ??
    (shellYear !== null && shellYear.id === state.yearId ? shellYear.label : '');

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
      'sbs-score-rankings.csv',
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
          'students_enrolled',
          'visitors_present',
          'visitors_enrolled',
          `students_missing_over_${ABSENCE_CONCERN_THRESHOLD}`,
        ],
        rows.map((row) => [
          row.quarter.label,
          String(row.sundaysHeld),
          String(row.studentsEnrolled),
          String(row.visitorsPresent),
          String(row.visitorsEnrolled),
          String(row.studentsFrequentlyAbsent),
        ]),
      ),
      `sbs-${yearLabel === '' ? 'year' : yearLabel.replace('/', '-')}-by-quarter.csv`,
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
      'sbs-frequent-absence.csv',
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
      'sbs-offering-summary.csv',
    );
  }

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="School year">
            <Select value={yearId} onChange={(event) => setYearId(event.target.value)}>
              {years.map((year) => (
                <option key={year.id} value={year.id}>
                  {year.label}
                  {year.status === 'active' ? ' · active' : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Quarter">
            <Select value={quarterId} onChange={(event) => setQuarterId(event.target.value)}>
              <option value="">Whole year</option>
              {state.quarters.map((quarter) => (
                <option key={quarter.id} value={quarter.id}>
                  {quarter.label}
                </option>
              ))}
            </Select>
          </Field>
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
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Card>

      <Card className="px-2">
        <Tabs
          label="Select report"
          items={[
            { value: 'year', label: 'By quarter', count: state.byQuarter.length },
            { value: 'rankings', label: 'Score rankings', count: state.rankings.length },
            { value: 'visitors', label: 'Visitors by class', count: state.visitors.length },
            { value: 'absences', label: 'Frequent absence', count: state.absences.length },
            { value: 'workforce', label: 'Workforce', count: state.workforce.length },
            { value: 'offering', label: 'Offering', count: state.offering.length },
          ]}
          value={report}
          onChange={setReport}
        />
      </Card>

      {report === 'year' ? (
        <Card className="overflow-hidden">
          <CardHeader
            title={`${yearLabel} by quarter`}
            subtitle="Visitors, enrolment and attendance · the whole year at a glance"
            action={
              <Button
                variant="outline"
                onClick={() => exportByQuarter(state.byQuarter)}
                disabled={state.byQuarter.length === 0}
              >
                <Download aria-hidden className="h-4 w-4" />
                Export
              </Button>
            }
          />
          {state.byQuarter.length === 0 ? (
            <EmptyState
              icon={<FileBarChart className="h-5 w-5" />}
              title="No quarters yet"
              description="This year has no quarters set up."
            />
          ) : (
            <Table caption="Each quarter of the year">
              <TableHead>
                <TableRow>
                  <TableHeaderCell isPinned>Quarter</TableHeaderCell>
                  <TableHeaderCell>Sundays</TableHeaderCell>
                  <TableHeaderCell>Students</TableHeaderCell>
                  <TableHeaderCell>Visitors</TableHeaderCell>
                  <TableHeaderCell>Enrolled</TableHeaderCell>
                  <TableHeaderCell className="text-right">
                    Missed {ABSENCE_CONCERN_THRESHOLD}+
                  </TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {state.byQuarter.map((row) => (
                  <TableRow key={row.quarter.id}>
                    <TableCell isPinned className="font-medium">
                      {row.quarter.label}
                    </TableCell>
                    <TableCell>{row.sundaysHeld}</TableCell>
                    <TableCell>{row.studentsEnrolled}</TableCell>
                    <TableCell>{row.visitorsPresent}</TableCell>
                    <TableCell>
                      {row.visitorsEnrolled === 0 ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        row.visitorsEnrolled
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {row.studentsFrequentlyAbsent === 0 ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <Badge tone="warning">{row.studentsFrequentlyAbsent}</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      ) : null}

      {report === 'visitors' ? (
        <Card className="overflow-hidden">
          <CardHeader
            title="Visitors by class"
            subtitle={
              quarterId === ''
                ? 'Every quarter · guests received and how many stayed'
                : 'Guests received and how many stayed'
            }
            action={
              <Button
                variant="outline"
                onClick={() => exportVisitors(state.visitors)}
                disabled={state.visitors.length === 0}
              >
                <Download aria-hidden className="h-4 w-4" />
                Export
              </Button>
            }
          />
          {state.visitors.length === 0 ? (
            <EmptyState
              icon={<UserPlus className="h-5 w-5" />}
              title="No visitors recorded"
              description={
                quarterId === ''
                  ? 'No class has recorded a visitor this year yet.'
                  : 'No class recorded a visitor in that quarter.'
              }
            />
          ) : (
            <Table caption="Visitors received and enrolled, by class and quarter">
              <TableHead>
                <TableRow>
                  <TableHeaderCell isPinned>Class</TableHeaderCell>
                  <TableHeaderCell>Quarter</TableHeaderCell>
                  <TableHeaderCell>Received</TableHeaderCell>
                  <TableHeaderCell>Enrolled</TableHeaderCell>
                  <TableHeaderCell className="text-right">To follow up</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {state.visitors.map((row) => (
                  <TableRow key={`${row.classId}-${row.quarterId}`}>
                    <TableCell isPinned className="font-medium">
                      {row.className}
                      <span className="ml-1.5 text-xs font-normal text-slate-400">
                        {row.categoryName}
                      </span>
                    </TableCell>
                    <TableCell className="text-slate-500">{row.quarterLabel}</TableCell>
                    <TableCell>{row.received}</TableCell>
                    <TableCell>
                      {row.enrolled === 0 ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <Badge tone="success">{row.enrolled}</Badge>
                      )}
                    </TableCell>
                    {/* Guests who have come often enough to be asked and have not been. This is the
                        column that turns the report into an action rather than a tally. */}
                    <TableCell className="text-right">
                      {row.awaitingConversion === 0 ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <Badge tone="warning">{row.awaitingConversion}</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      ) : null}

      {report === 'absences' ? (
        <Card className="overflow-hidden">
          <CardHeader
            title="Frequent absence"
            subtitle={`Students who missed more than ${ABSENCE_CONCERN_THRESHOLD} Sundays · unmarked registers are not counted against them`}
            action={
              <Button
                variant="outline"
                onClick={() => exportAbsences(state.absences)}
                disabled={state.absences.length === 0}
              >
                <Download aria-hidden className="h-4 w-4" />
                Export
              </Button>
            }
          />
          {state.absences.length === 0 ? (
            <EmptyState
              icon={<UserX className="h-5 w-5" />}
              title="Nobody to follow up"
              description={`No student has missed more than ${ABSENCE_CONCERN_THRESHOLD} Sundays in this period.`}
            />
          ) : (
            <Table caption="Students with frequent absences">
              <TableHead>
                <TableRow>
                  <TableHeaderCell isPinned>Student</TableHeaderCell>
                  <TableHeaderCell>Class</TableHeaderCell>
                  <TableHeaderCell className="text-right">Missed</TableHeaderCell>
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
                    <TableCell className="text-right font-semibold">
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
        </Card>
      ) : null}

      {report === 'workforce' ? (
        <Card className="overflow-hidden">
          <CardHeader
            title="Workforce attendance"
            subtitle="Thursday prep and Sunday teaching"
            action={
              <Button
                variant="outline"
                onClick={() => exportWorkforce(state.workforce)}
                disabled={state.workforce.length === 0}
              >
                <Download aria-hidden className="h-4 w-4" />
                Export
              </Button>
            }
          />
          {state.workforce.length === 0 ? (
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title="No workforce yet"
              description="Add workforce members to see their attendance."
            />
          ) : (
            <Table caption="Workforce attendance across prep and Sunday">
              <TableHead>
                <TableRow>
                  <TableHeaderCell isPinned>Person</TableHeaderCell>
                  <TableHeaderCell>Class</TableHeaderCell>
                  <TableHeaderCell>Prep</TableHeaderCell>
                  <TableHeaderCell className="text-right">Sunday</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {state.workforce.map((row) => (
                  <TableRow key={row.profile.id}>
                    <TableCell isPinned>
                      <span className="flex items-center gap-1.5 font-medium">
                        {row.profile.fullName}
                        {row.isAlwaysRemote ? (
                          <Mic aria-label="Always remote" className="h-3.5 w-3.5 text-primary" />
                        ) : null}
                      </span>
                    </TableCell>
                    <TableCell className="text-slate-500">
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
        </Card>
      ) : null}

      {report === 'rankings' ? (
        <Card className="overflow-hidden">
          <CardHeader
            title="Score rankings"
            subtitle="For prize decisions · ties share a rank"
            action={
              <Button
                variant="outline"
                onClick={() => exportRankings(state.rankings)}
                disabled={state.rankings.length === 0}
              >
                <Download aria-hidden className="h-4 w-4" />
                Export
              </Button>
            }
          />
          {state.rankings.length === 0 ? (
            <EmptyState
              icon={<Trophy className="h-5 w-5" />}
              title="Nothing to rank yet"
              description="Rankings appear once registers have been recorded."
            />
          ) : (
            <Table caption="Student score rankings">
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Rank</TableHeaderCell>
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
                    <TableCell className="text-right text-slate-600">
                      {row.averageScore.toFixed(1)}/{MAX_SESSION_SCORE}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <CardHeader
            title="Offering by class"
            subtitle={`${formatNaira(offeringTotal)} in total`}
            action={
              <Button
                variant="outline"
                onClick={() => exportOffering(state.offering)}
                disabled={state.offering.length === 0}
              >
                <Download aria-hidden className="h-4 w-4" />
                Export
              </Button>
            }
          />
          {state.offering.length === 0 ? (
            <EmptyState
              icon={<Coins className="h-5 w-5" />}
              title="No offering recorded"
              description="Totals appear once classes record their Sunday offering."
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
                {state.offering.map((row) => (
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
        </Card>
      )}

      <Card className="p-4">
        <Badge tone="warning">Not yet scoped</Badge>
        <p className="mt-2 text-sm text-slate-600">
          The year-end workforce review is still to be defined. Thursday and Sunday attendance is
          being collected for it, and the report will be built once its format is agreed.
        </p>
      </Card>
    </div>
  );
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
