import Link from "next/link";

export default function NotFound() {
  return (
    <div className="space-y-6 py-10">
      <h1 className="font-display text-[2.6rem] font-extrabold leading-[0.95] tracking-[-0.035em]">
        Ye page ghar se bahar ho gaya
      </h1>
      <p className="text-muted">The link is old or mistyped. The live picks are still open.</p>
      <div className="flex flex-wrap gap-3">
        <Link prefetch={false} href="/" className="rounded-full bg-rani px-5 py-3 font-display font-bold text-white">
          Make your picks
        </Link>
        <Link prefetch={false} href="/leaderboard" className="rounded-full bg-violet-2 px-5 py-3 font-display font-bold">
          Leaderboard
        </Link>
      </div>
    </div>
  );
}
