import type { Metadata } from "next";
import Link from "next/link";
import { CreateLeague, EditName, SignInCard, SignOutButton } from "@/components/AccountBits";
import { ensureProfile } from "@/lib/profile";
import { supabaseServer } from "@/lib/supabase/server";
import { formatIST } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My picks" };

type PickRow = {
  pick_id: string;
  event_title: string;
  season_name: string;
  option_label: string;
  lock_at: string;
  event_status: "open" | "settled" | "void";
  is_correct: boolean | null;
  points: number | null;
  doubled: boolean;
};
type LeagueRow = { league_id: string; name: string; invite_code: string; members: number };

export default async function MePage() {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || user.is_anonymous) {
    return (
      <div className="space-y-8">
        <h1 className="font-display text-[2.9rem] font-extrabold leading-[0.92] tracking-[-0.035em]">
          Mera andaaza
        </h1>
        <SignInCard
          next="/me"
          title="Sign in to see your record"
          body="Your picks, points, saboots and leagues, all in one place."
        />
      </div>
    );
  }

  await ensureProfile(supabase, user);
  const [{ data: profile }, { data: pickData }, { data: leagueData }, { data: statData }] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
    supabase.rpc("get_my_picks"),
    supabase.rpc("get_my_leagues"),
    supabase.rpc("get_my_stats"),
  ]);
  const st = (statData as { streak: number; best_streak: number }[] | null)?.[0];
  const picks = (pickData ?? []) as PickRow[];
  const leagues = (leagueData ?? []) as LeagueRow[];
  const points = picks.reduce((a, p) => a + (p.points ?? 0), 0);
  const settled = picks.filter((p) => p.event_status === "settled");
  const correct = settled.filter((p) => p.is_correct).length;

  return (
    <div className="space-y-10">
      <header className="space-y-5">
        <div className="flex items-start justify-between gap-4">
          <h1 className="min-w-0 break-words font-display text-[2.9rem] font-extrabold leading-[0.92] tracking-[-0.035em]">
            {profile?.display_name ?? "Mera andaaza"}
          </h1>
          <SignOutButton />
        </div>
        <EditName current={profile?.display_name ?? ""} />
        <div className="grid grid-cols-3 gap-2">
          {[
            { value: points, label: "points" },
            { value: `${correct}/${settled.length}`, label: "called right" },
            { value: `${Number(st?.streak ?? 0)}`, label: `in a row, best ${Number(st?.best_streak ?? 0)}` },
          ].map((s) => (
            <div key={s.label} className="rounded-[18px] bg-violet-2 px-4 py-3">
              <p className="font-display text-2xl font-extrabold">{s.value}</p>
              <p className="text-xs font-semibold text-muted">{s.label}</p>
            </div>
          ))}
        </div>
      </header>

      <section className="space-y-4">
        <h2 className="font-display text-[1.6rem] font-bold tracking-[-0.02em]">Leagues</h2>
        {leagues.length > 0 && (
          <ul className="space-y-2">
            {leagues.map((l) => (
              <li key={l.league_id}>
                <Link
                  href={`/l/${l.invite_code}`}
                  className="flex items-center justify-between rounded-[18px] bg-violet-2 px-4 py-3.5 hover:bg-violet-3"
                >
                  <span className="font-display text-lg font-bold">{l.name}</span>
                  <span className="text-sm text-muted">
                    {Number(l.members)} {Number(l.members) === 1 ? "player" : "players"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm leading-relaxed text-muted">
          {leagues.length === 0
            ? "Start a league for your friends or office. Your picks count in every league you join."
            : "Start another one for a different group."}
        </p>
        <CreateLeague />
      </section>

      <section className="space-y-4">
        <h2 className="font-display text-[1.6rem] font-bold tracking-[-0.02em]">Your picks</h2>
        {picks.length === 0 ? (
          <p className="text-sm text-muted">
            No picks yet.{" "}
            <Link href="/" className="font-semibold text-ink underline underline-offset-4">
              Make your first andaaza
            </Link>
            .
          </p>
        ) : (
          <ul className="space-y-2">
            {picks.map((p) => (
              <li key={p.pick_id}>
                <Link
                  href={`/p/${p.pick_id}`}
                  className="flex items-center gap-4 rounded-[18px] bg-violet-2 px-4 py-3.5 hover:bg-violet-3"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-muted">{p.event_title}</span>
                    <span className="block font-display text-lg font-bold">
                      {p.option_label}
                      {p.doubled && <span className="ml-2 text-sm text-marigold">x2</span>}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-sm font-semibold">
                    {p.event_status === "settled" ? (
                      p.is_correct ? (
                        <span className="text-marigold">+{p.points ?? 0}</span>
                      ) : (
                        <span className="text-muted">{p.points && p.points < 0 ? p.points : `Missed${p.points ? ` (+${p.points})` : ""}`}</span>
                      )
                    ) : p.event_status === "void" ? (
                      <span className="text-muted">Cancelled</span>
                    ) : (
                      <span className="text-muted">Locks {formatIST(p.lock_at)}</span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
