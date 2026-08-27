import Image from 'next/image';
import Link from 'next/link';

export const metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col">
      <div className="h-1 bg-brand-red" />
      <div className="flex flex-1 items-center justify-center p-4">
        <div className="card w-full max-w-sm p-8 text-center">
          <Image
            src="/images/GofamintLogo.png"
            alt=""
            width={56}
            height={56}
            className="mx-auto"
          />
          <p className="mt-4 text-sm font-semibold text-slate-900">Page not found</p>
          <p className="mt-1 text-sm text-slate-500">
            That page does not exist, or you may not have access to it.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            Back to Sunday Bible School
          </Link>
        </div>
      </div>
    </main>
  );
}
