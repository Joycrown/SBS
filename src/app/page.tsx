import Image from 'next/image';
import Link from 'next/link';
import { BookOpenCheck, Mic, Users } from 'lucide-react';
import { APP_NAME, CHURCH_NAME, SCHOOL_NAME } from '@/lib/config/church';

// absolute: the landing page names itself in full rather than being framed by the title template.
export const metadata = { title: { absolute: `${APP_NAME} — ${CHURCH_NAME}` } };

const HIGHLIGHTS = [
  { icon: Users, label: 'Class registers', detail: 'Attendance, scores and offering' },
  { icon: BookOpenCheck, label: 'Four categories', detail: 'Adults, Youths, Teenagers, Children' },
  { icon: Mic, label: 'Online prep class', detail: 'Thursday preparatory sessions' },
];

export default function WelcomePage() {
  return (
    <main className="flex min-h-dvh flex-col">
      <div className="h-1 bg-brand-red" />

      <div className="flex flex-1 flex-col items-center justify-center p-6">
        <div className="w-full max-w-sm text-center">
          <Image
            src="/images/GofamintLogo.png"
            alt={CHURCH_NAME}
            width={88}
            height={88}
            className="mx-auto"
            priority
          />

          {/* The school, not the software: this heading sits directly above the church's name. */}
          <h1 className="mt-5 text-2xl font-bold text-primary">{SCHOOL_NAME}</h1>
          <p className="mt-1.5 text-balance text-sm text-slate-500">{CHURCH_NAME}</p>

          <ul className="mt-8 space-y-2.5 text-left">
            {HIGHLIGHTS.map((item) => (
              <li
                key={item.label}
                className="flex items-center gap-3 rounded-xl bg-white p-3 shadow-card"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-subtle text-primary">
                  <item.icon aria-hidden className="h-[18px] w-[18px]" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-900">{item.label}</span>
                  <span className="block truncate text-xs text-slate-500">{item.detail}</span>
                </span>
              </li>
            ))}
          </ul>

          <Link
            href="/login"
            className="mt-8 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-primary px-6 text-sm font-semibold text-white transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2"
          >
            Sign in
          </Link>

          <p className="mt-4 text-xs text-slate-400">
            Accounts are created by the Sunday Bible School administrator.
          </p>
        </div>
      </div>
    </main>
  );
}
