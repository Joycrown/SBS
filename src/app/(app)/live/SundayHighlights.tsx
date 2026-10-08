import { Percent, Trophy, UserRoundPlus } from 'lucide-react';
import { sundayHighlights, turnoutPercent, type ClassTally } from '@/lib/domain/liveAttendance';
import { cn } from '@/lib/utils/cn';

/**
 * The three classes worth naming on a Sunday: most students present, the fullest roll, and the most
 * visitors. Shared by the live page and the admin's Sunday report, so the two can never crown
 * different classes for the same Sunday.
 */
export function SundayHighlights({
  rows,
  variant = 'cards',
}: {
  rows: readonly ClassTally[];
  /** Cards stand alone on the live page; plain tiles sit inside the admin's report card. */
  variant?: 'cards' | 'plain';
}) {
  const highlights = sundayHighlights(rows);

  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Highlight
        icon={<Trophy aria-hidden className="h-4 w-4" />}
        label="Highest attendance"
        leaders={highlights.mostAttended}
        figure={(top) => `${plural(top.attended, 'student', 'students')} present`}
        empty="Nobody marked present yet"
        variant={variant}
      />
      <Highlight
        icon={<Percent aria-hidden className="h-4 w-4" />}
        label="Best turnout"
        leaders={highlights.bestTurnout}
        figure={(top, isTie) =>
          // Tied classes share a percentage but not a roll, so a tie shows only what they share.
          isTie
            ? `${turnoutPercent(top)}% of their students came`
            : `${top.attended} of ${top.enrolled} students came (${turnoutPercent(top)}%)`
        }
        empty="Nobody marked present yet"
        variant={variant}
      />
      <Highlight
        icon={<UserRoundPlus aria-hidden className="h-4 w-4" />}
        label="Most visitors"
        leaders={highlights.mostVisitors}
        figure={(top) => plural(top.visitors, 'visitor', 'visitors')}
        empty="No visitors yet"
        variant={variant}
      />
    </div>
  );
}

function Highlight({
  icon,
  label,
  leaders,
  figure,
  empty,
  variant,
}: {
  icon: React.ReactNode;
  label: string;
  leaders: readonly ClassTally[];
  figure: (top: ClassTally, isTie: boolean) => string;
  empty: string;
  variant: 'cards' | 'plain';
}) {
  const top = leaders[0];

  return (
    <div
      className={cn(
        'p-4',
        variant === 'cards' ? 'card' : 'rounded-xl border border-slate-100 bg-slate-50/60',
      )}
    >
      <div className="flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-subtle text-primary">
          {icon}
        </span>
        <p className="label-micro">{label}</p>
      </div>
      {top === undefined ? (
        <p className="mt-2 text-sm text-slate-500">{empty}</p>
      ) : (
        <>
          <p className="mt-2 text-base font-bold text-slate-900">
            {joinNames(leaders.map((row) => row.className))}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {leaders.length > 1 ? 'Tied · ' : ''}
            {figure(top, leaders.length > 1)}
          </p>
        </>
      )}
    </div>
  );
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** "Adults A", "Adults A and Youths B", "Adults A, Youths B and Teens A". */
function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;
}
