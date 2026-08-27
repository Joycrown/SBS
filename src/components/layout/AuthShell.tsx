import Image from 'next/image';
import { CHURCH_NAME, SCHOOL_NAME } from '@/lib/config/church';

export interface AuthShellProps {
  title: string;
  description?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export function AuthShell({ title, description, footer, children }: AuthShellProps) {
  return (
    <div className="flex min-h-dvh flex-col">
      <div className="h-1 bg-brand-red" />

      <div className="flex flex-1 items-center justify-center p-4">
        <div className="w-full max-w-sm">
          <div className="mb-6 text-center">
            <Image
              src="/images/GofamintLogo.png"
              alt={CHURCH_NAME}
              width={64}
              height={64}
              className="mx-auto"
              priority
            />
            <h1 className="mt-4 text-lg font-bold text-primary">{title}</h1>
            {description === undefined ? null : (
              <p className="mt-1 text-sm text-slate-500">{description}</p>
            )}
          </div>

          <div className="card p-6">{children}</div>

          {footer === undefined ? null : (
            <div className="mt-4 text-center text-sm text-slate-500">{footer}</div>
          )}

          <p className="mt-6 text-balance text-center text-xs text-slate-400">
            {SCHOOL_NAME} · {CHURCH_NAME}
          </p>
        </div>
      </div>
    </div>
  );
}
