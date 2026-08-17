import Image from 'next/image';

export default function HomePage() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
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
      </div>
    </main>
  );
}
