import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLiveSeasons } from "@/lib/game";
import { getArmies, getMyArmy, guestVisibleIds } from "@/lib/armies";
import { supabaseServer } from "@/lib/supabase/server";
import SaveNudge from "@/components/SaveNudge";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ season: string }>;
  searchParams: Promise<{ view?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { season: slug } = await params;
  const season = (await getLiveSeasons(await supabaseServer())).find(
    (s) => s.slug === slug,
  );
  if (!season) return {};
  return {
    title: `${season.name} fan army leaderboard`,
    description: `Which ${season.name} fan army is on top? Armies score from their fans' correct picks.`,
    alternates: { canonical: `/armies/${season.slug}` },
  };
}

export default async function ArmiesPage({ params, searchParams }: Props) {
  const { season: slug } = await params;
  const { view } = await searchParams;
  const week = view !== "season";
  const supabase = await supabaseServer();
  const season = (await getLiveSeasons(supabase)).find((s) => s.slug === slug);
  if (!season) notFound();

  const [{ data: auth }, rowsRaw] = await Promise.all([
    supabase.auth.getUser(),
    getArmies(supabase, season.id),
  ]);
  const me = auth.user?.id ?? null;
  // Guests see the top 3 armies; the rest (and where their own army sits) unlock with a saved account.
  const guest = !auth.user || !!auth.user.is_anonymous;
  const SHOWN = 3;
  const mine = await getMyArmy(supabase, season.id, me);

  const live = rowsRaw.filter((r) => !r.evicted);
  const out = rowsRaw.filter((r) => r.evicted);
  const sorted = week
    ? [...live].sort(
        (a, b) => b.week_points - a.week_points || a.rank_now - b.rank_now,
      )
    : live;
  // Guests: the season top 3 first (in this tab's order), then the rest locked.
  const visible = guestVisibleIds(rowsRaw);
  const rows = guest
    ? [
        ...sorted.filter((r) => visible.has(r.option_id)),
        ...sorted.filter((r) => !visible.has(r.option_id)),
      ]
    : sorted;
  const value = (r: (typeof rows)[number]) => (week ? r.week_points : r.points);
  const top = rows[0];
  const second = rows[1];
  const climber = [...live]
    .filter((r) => r.rank_before - r.rank_now > 0)
    .sort(
      (a, b) => b.rank_before - b.rank_now - (a.rank_before - a.rank_now),
    )[0];
  const line =
    guest && climber && !visible.has(climber.option_id)
      ? top && value(top) > 0
        ? `${top.label} Army is on top right now. Is your favourite close behind?`
        : "No army has scored yet. Your next correct pick could put yours on top."
      : climber
        ? `${climber.label} Army climbed ${climber.rank_before - climber.rank_now} ${climber.rank_before - climber.rank_now === 1 ? "spot" : "spots"} this week. ${top && top.option_id !== climber.option_id ? `${top.label} Army fans, the #1 spot is not safe.` : ""}`
        : top && value(top) > 0
          ? `${top.label} Army is on top${second && value(second) > 0 ? `, ${value(top) - value(second)} points ahead of ${second.label} Army` : ""}.`
          : "No army has scored yet. Your next correct pick could put yours on top.";

  return (
    <div className="space-y-5">
      <header className="space-y-2 pt-1">
        <Link prefetch={false}
          href={`/play/${season.slug}`}
          className="text-sm font-bold text-muted underline-offset-4 hover:underline"
        >
          ‹ {season.name}
        </Link>
        <h1 className="font-display text-[2.3rem] font-extrabold leading-[0.92] tracking-[-0.04em]">
          Army leaderboard
        </h1>
        <p className="max-w-[38ch] text-[0.95rem] leading-snug text-muted">
          Your army is who you pick to win {season.name}. When you call any
          question right, your points also go to your army.
        </p>
      </header>

      <div className="flex gap-2">
        <Link prefetch={false}
          href={`/armies/${season.slug}`}
          className={`rounded-full px-3.5 py-1.5 text-sm font-extrabold ${week ? "bg-ink text-violet" : "bg-violet-2 text-muted"}`}
        >
          This week
        </Link>
        <Link prefetch={false}
          href={`/armies/${season.slug}?view=season`}
          className={`rounded-full px-3.5 py-1.5 text-sm font-extrabold ${!week ? "bg-ink text-violet" : "bg-violet-2 text-muted"}`}
        >
          Season
        </Link>
      </div>

      <ol className="space-y-2">
        {rows.map((r, i) => {
          const moved = r.rank_before - r.rank_now;
          const yours = mine === r.option_id;
          const place = sorted.indexOf(r) + 1;
          if (guest && i >= SHOWN) {
            return (
              <li key={r.option_id}>
                {i === SHOWN && (
                  <div className="mb-2">
                    <SaveNudge
                      from="armies_gate"
                      gate
                      dismissable={false}
                      title="Where's your favourite?"
                      body={`${rows.length - SHOWN} more armies below. Save your spot to see every army, its points and where yours ranks.`}
                    />
                  </div>
                )}
                <div
                  aria-hidden
                  className={`flex items-center gap-3 rounded-2xl px-3.5 py-3 ${yours ? "bg-rani/15" : "bg-violet-2/70"}`}
                >
                  <span className="w-6 font-display text-base font-extrabold text-muted">
                    ?
                  </span>
                  <span className="min-w-0 flex-1">
                    {yours ? (
                      <span className="block truncate font-display text-[1.05rem] font-extrabold">
                        {r.label} Army (you)
                      </span>
                    ) : (
                      <span className="block h-4 w-32 rounded-full bg-white/15 blur-[3px]" />
                    )}
                  </span>
                  <span className="h-4 w-12 rounded-full bg-white/15 blur-[3px]" />
                </div>
              </li>
            );
          }
          return (
            <li key={r.option_id}>
              <Link prefetch={false}
                href={`/armies/${season.slug}/${r.option_id}`}
                className={`flex items-center gap-3 rounded-2xl px-3.5 py-3 ${
                  yours
                    ? "bg-rani/15 outline-[1.5px] outline-dashed outline-rani -outline-offset-[1.5px]"
                    : "bg-violet-2 hover:bg-violet-3"
                }`}
              >
                <span className="w-6 font-display text-base font-extrabold text-muted">
                  {place}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display text-[1.05rem] font-extrabold">
                    {r.label} Army{yours ? " (you)" : ""}
                  </span>
                </span>
                <span className="flex flex-col items-end">
                  <span className="font-display text-base font-extrabold">
                    {value(r)} pts
                  </span>
                  <span
                    className={`text-[11px] font-extrabold ${moved > 0 ? "text-[#4ade80]" : moved < 0 ? "text-[#f87171]" : "text-muted"}`}
                  >
                    {moved > 0
                      ? `▲${moved} this week`
                      : moved < 0
                        ? `▼${-moved} this week`
                        : "No change"}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>

      <p className="rounded-2xl bg-[#22134d] px-4 py-3 text-sm font-semibold leading-snug">
        <span className="text-marigold">{line}</span>
      </p>

      {out.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-extrabold text-muted">
            Out of the house
          </h2>
          {out.map((r) => (
            <div
              key={r.option_id}
              className="flex items-center justify-between rounded-2xl bg-violet-2/60 px-3.5 py-2.5 text-sm text-muted"
            >
              <span className="font-bold line-through decoration-2">
                {r.label} Army
              </span>
              <span>
                {mine === r.option_id
                  ? "Your army is out. Pick a new one."
                  : "Frozen"}
              </span>
            </div>
          ))}
        </section>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        <Link prefetch={false}
          href={`/play/${season.slug}`}
          className="rounded-2xl bg-ink py-3 text-center text-sm font-extrabold text-violet"
        >
          {mine ? "Make a pick" : "Join an army"}
        </Link>
        <Link prefetch={false}
          href="/leaderboard"
          className="rounded-2xl bg-violet-2 py-3 text-center text-sm font-bold hover:bg-violet-3"
        >
          Player leaderboard
        </Link>
      </div>
      <p className="text-xs text-muted">
        Guests count at half points. Switch your winner pick any time; your
        points move with you.
      </p>
    </div>
  );
}
