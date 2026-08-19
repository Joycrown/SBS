import Image from 'next/image';
import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="card w-full max-w-sm p-8 text-center">
        <Image
          src="/images/GofamintLogo.png"
          alt="Gospel Faith Mission International"
          width={72}
          height={72}
          className="mx-auto"
          priority
        />
        <h1 className="mt-5 text-xl font-bold text-primary">Sunday Bible School</h1>
        <p className="mt-1 text-sm text-slate-500">Gospel Faith Mission International</p>

        <Link
          href="/admin"
          className="mt-6 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2"
        >
          Continue
        </Link>
      </div>
    </main>
  );
}
