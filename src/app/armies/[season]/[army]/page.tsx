import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLiveSeasons } from "@/lib/game";
import { getArmies, getArmyFans, getMyArmy } from "@/lib/armies";
import { siteUrl } from "@/lib/env";
import { supabaseServer } from "@/lib/supabase/server";
import SaveNudge from "@/components/SaveNudge";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ season: string; army: string }>;
  searchParams?: Promise<{ joined?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { season: slug, army } = await params;
  const supabase = await supabaseServer();
  const season = (await getLiveSeasons(supabase)).find((s) => s.slug === slug);
  if (!season) return {};
  const row = (await getArmies(supabase, season.id)).find(
    (r) => r.option_id === army,
  );
  if (!row) return {};
  return {
    title: `${row.label} Army, ${season.name}`,
    description: `${row.label} Army is #${row.rank_now} among ${season.name} fan armies with ${row.points} points.`,
    robots: { index: false },
  };
}

export default async function ArmyPage({ params, searchParams }: Props) {
  const { season: slug, army } = await params;
  const joined = (await searchParams)?.joined === "1";
  const supabase = await supabaseServer();
  const season = (await getLiveSeasons(supabase)).find((s) => s.slug === slug);
  if (!season) notFound();

  const [rows, fans, { data: auth }] = await Promise.all([
    getArmies(supabase, season.id),
    getArmyFans(supabase, season.id, army),
    supabase.auth.getUser(),
  ]);
  const row = rows.find((r) => r.option_id === army);
  if (!row) notFound();
  const me = auth.user?.id ?? null;
  const mine = await getMyArmy(supabase, season.id, me);
  const yours = mine === army;

  const live = rows.filter((r) => !r.evicted);
  // Guests see the top 3 armies (this week or overall). Others, and their own rank, unlock with a saved account.
  const guest = !auth.user || !!auth.user.is_anonymous;
  const weekTop = [...live]
    .sort((a, b) => b.week_points - a.week_points || a.rank_now - b.rank_now)
    .slice(0, 3);
  const locked =
    guest && !row.evicted && live.indexOf(row) >= 3 && !weekTop.includes(row);
  const above = row.evicted ? undefined : live[live.indexOf(row) - 1];
  const gap = above ? Math.max(0, above.points - row.points) + 1 : 0;
  const share = `${row.label} Army needs you. Andaaza pe join kar: ${siteUrl()}/play/${season.slug}?s=wa`;

  return (
    <div className="space-y-5">
      <Link
        href={`/armies/${season.slug}`}
        className="text-sm font-bold text-muted underline-offset-4 hover:underline"
      >
        ‹ Army leaderboard
      </Link>

      {joined && yours && guest && (
        <section className="space-y-3">
          <div className="rounded-[22px] bg-marigold px-4 py-3.5 text-violet">
            <p className="font-display text-xl font-extrabold leading-tight">
              You&apos;re in {row.label} Army.
            </p>
            <p className="mt-0.5 text-sm font-bold">
              Every point you score now also goes to {row.label} Army.
            </p>
          </div>
          <SaveNudge
            from="joined_gate"
            gate
            tone="light"
            dismissable={false}
            title="See where you stand"
            body={`Save your spot to see your rank among ${row.label} Army fans, get full points instead of half, and come back tomorrow.`}
          />
        </section>
      )}

      {joined && yours && !guest && (
        <section className="rounded-[22px] bg-marigold px-4 py-3.5 text-violet">
          <p className="font-display text-xl font-extrabold leading-tight">
            You&apos;re in {row.label} Army. +25 added.
          </p>
          <p className="mt-0.5 text-sm font-bold">
            {(() => {
              const meRow = fans.find((f) => f.is_me);
              return meRow
                ? `You're #${meRow.rnk} of ${row.fans} fans. Every right call pushes you and the army up.`
                : `Every point you score now also goes to ${row.label} Army.`;
            })()}
          </p>
          <Link
            href={`/play/${season.slug}`}
            className="mt-2 inline-block rounded-full bg-violet px-4 py-2 text-sm font-extrabold text-ink"
          >
            Make your picks ›
          </Link>
        </section>
      )}

      <section className="rounded-[22px] bg-gradient-to-br from-[#7b3ff2] to-rani p-4 text-white">
        <p className="text-xs font-extrabold opacity-90">
          {row.evicted
            ? `Out of ${season.name}`
            : locked
              ? `#? in ${season.name}`
              : `#${row.rank_now} in ${season.name}`}
        </p>
        <h1 className="font-display text-[2rem] font-extrabold leading-none tracking-[-0.03em]">
          {row.label} Army
        </h1>
        {locked ? (
          <p className="mt-2 text-sm font-bold opacity-90">
            Rank and points are hidden for guests.
          </p>
        ) : (
          <>
            <p className="mt-1 font-display text-xl font-extrabold">
              {row.points} pts
            </p>
            <p className="text-sm font-semibold opacity-90">
              {row.week_points} this week
            </p>
          </>
        )}
      </section>

      {locked && !(joined && yours) ? (
        <SaveNudge
          from="army_gate"
          gate
          dismissable={false}
          title={`Where does ${row.label} Army stand?`}
          body="Save your spot to see every army's rank and points, and the top fans."
        />
      ) : locked ? null : row.evicted ? (
        <p className="rounded-2xl bg-[#22134d] px-4 py-3 text-sm font-semibold text-[#ff7cc0]">
          {row.label} has been evicted, so this army is frozen.{" "}
          {yours
            ? "Pick a new army to keep scoring. Your points come with you."
            : ""}
        </p>
      ) : above ? (
        <p className="flex items-center justify-between gap-3 rounded-2xl bg-[#22134d] px-4 py-3 text-sm">
          <span>
            To pass <strong>{above.label} Army</strong>
          </span>
          <strong className="text-marigold">{gap} pts to go</strong>
        </p>
      ) : (
        <p className="rounded-2xl bg-[#22134d] px-4 py-3 text-sm font-semibold text-marigold">
          {row.points > 0
            ? "#1 right now. Every other army is coming for this spot."
            : "No points yet. One right call puts this army on the board."}
        </p>
      )}

      {!locked && (
        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold">Top fans</h2>
          {fans.length === 0 && (
            <p className="text-sm text-muted">No fans yet. Be the first.</p>
          )}
          {fans.map((f) => (
            <div
              key={f.user_id}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm ${
                f.is_me
                  ? "bg-rani/15 outline-[1.5px] outline-dashed outline-rani -outline-offset-[1.5px]"
                  : "bg-violet-2"
              }`}
            >
              <span className="w-6 font-display font-extrabold text-muted">
                {f.rnk}
              </span>
              <span className="min-w-0 flex-1 truncate font-bold">
                {f.is_me ? "You" : f.display_name}
                {f.is_guest && (
                  <span className="ml-1.5 text-[11px] font-semibold opacity-70">
                    guest
                  </span>
                )}
              </span>
              <span className="font-display font-extrabold">
                {f.points} pts
              </span>
            </div>
          ))}
        </section>
      )}

      <p className="rounded-2xl bg-[#22134d] px-4 py-3 text-[13px] leading-snug text-muted">
        <strong className="text-ink">How army points work.</strong> When a fan
        calls it right, their points also go to their army. An army&apos;s total
        is all its fans&apos; points added up. If a fan switches armies, their
        points go with them.
      </p>

      {row.evicted ? (
        <Link
          href={`/play/${season.slug}`}
          className="block rounded-2xl bg-ink py-3 text-center text-sm font-extrabold text-violet"
        >
          Pick a new army
        </Link>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(share)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-2xl bg-[#25d366] py-3 text-center text-sm font-extrabold text-[#0b2b17]"
          >
            Recruit for {row.label}
          </a>
          <Link
            href={
              yours
                ? `/play/${season.slug}`
                : `/play/${season.slug}?join=${row.option_id}`
            }
            className="rounded-2xl bg-ink py-3 text-center text-sm font-extrabold text-violet"
          >
            {yours ? "Make a pick" : `Join ${row.label} Army`}
          </Link>
        </div>
      )}
    </div>
  );
}
