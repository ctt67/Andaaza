import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LeagueActions } from "@/components/AccountBits";
import ShareButtons from "@/components/ShareButtons";
import { siteUrl } from "@/lib/env";
import { getLiveSeason } from "@/lib/game";
import { ensureProfile } from "@/lib/profile";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ code: string }> };
type League = {
  league_id: string;
  name: string;
  invite_code: string;
  owner_name: string;
  members: number;
  is_member: boolean;
};
type Row = { user_id: string; display_name: string; points: number; correct: number };

async function getLeague(code: string): Promise<League | null> {
  if (!/^[a-z0-9]{4,16}$/i.test(code)) return null;
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("get_league", { p_code: code });
  return (data as League[] | null)?.[0] ?? null;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { code } = await params;
  const league = await getLeague(code);
  if (!league) return { title: "League not found" };
  const title = `Join ${league.name} on Andaaza`;
  return {
    title,
    description: `${league.owner_name} invited you. Pick who goes, who wins, and beat your friends.`,
    openGraph: { title },
  };
}

export default async function LeaguePage({ params }: Params) {
  const { code } = await params;
  const league = await getLeague(code);
  if (!league) notFound();

  const supabase = await supabaseServer();
  const [{ data: auth }, season] = await Promise.all([supabase.auth.getUser(), getLiveSeason(supabase)]);
  const user = auth.user;
  const signedIn = !!user && !user.is_anonymous;
  await ensureProfile(supabase, user);

  const { data } = season
    ? await supabase.rpc("get_league_leaderboard", { p_code: code, p_season: season.id })
    : { data: [] };
  const rows = (data ?? []) as Row[];
  const url = `${siteUrl()}/l/${league.invite_code}`;

  return (
    <div className="space-y-9">
      <header className="space-y-3">
        <p className="text-sm font-semibold text-muted">
          League by {league.owner_name}, {Number(league.members)}{" "}
          {Number(league.members) === 1 ? "player" : "players"}
        </p>
        <h1 className="font-display text-[2.9rem] font-extrabold leading-[0.92] tracking-[-0.035em]">
          {league.name}
        </h1>
        {season && <p className="text-muted">{season.name}</p>}
      </header>

      {season && (
        <Link prefetch={false}
          href={`/play/${season.slug}?s=league`}
          className="block rounded-full bg-marigold px-6 py-4 text-center font-display text-xl font-extrabold text-violet"
        >
          {league.is_member ? "Make your picks" : `Pick now, beat ${league.owner_name}`}
        </Link>
      )}

      <LeagueActions
        code={league.invite_code}
        leagueId={league.league_id}
        isMember={league.is_member}
        signedIn={signedIn}
      />

      {league.is_member && (
        <section className="space-y-3 rounded-[28px] bg-violet-2 p-6">
          <h2 className="font-display text-2xl font-bold tracking-[-0.02em]">Bring your people</h2>
          <p className="text-sm leading-relaxed text-muted">
            Anyone with this link can join. Their picks count here automatically.
          </p>
          <ShareButtons
            url={url}
            text={`${league.name} ka andaaza league. Join karo, dekhte hain kaun sahi nikalta hai.`}
            kind="league"
          />
        </section>
      )}

      <section className="space-y-4">
        <h2 className="font-display text-[1.6rem] font-bold tracking-[-0.02em]">Table</h2>
        {rows.length === 0 ? (
          <p className="text-sm text-muted">No players yet.</p>
        ) : (
          <ol className="space-y-2">
            {rows.map((r, i) => {
              const isMe = r.user_id === user?.id;
              return (
                <li
                  key={r.user_id}
                  className={`flex items-center gap-4 rounded-[18px] px-4 py-3.5 ${
                    isMe ? "bg-rani text-white" : i === 0 && Number(r.points) > 0 ? "bg-marigold text-violet" : "bg-violet-2"
                  }`}
                >
                  <span className="w-7 text-right font-display text-xl font-extrabold opacity-80">{i + 1}</span>
                  <span className="flex-1 truncate font-display text-lg font-bold">
                    {r.display_name}
                    {isMe && <span className="ml-2 text-sm font-semibold opacity-80">you</span>}
                  </span>
                  <span className="text-right leading-tight">
                    <span className="block font-display text-xl font-extrabold">{Number(r.points)}</span>
                    <span className="block text-[11px] font-semibold opacity-75">{Number(r.correct)} correct</span>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        <p className="text-sm text-muted">
          Points come from the same picks you make on the{" "}
          <Link prefetch={false} href={season ? `/play/${season.slug}` : "/"} className="font-semibold text-ink underline underline-offset-4">
            pick page
          </Link>
          . Pick once, it counts in every league.
        </p>
      </section>
    </div>
  );
}
