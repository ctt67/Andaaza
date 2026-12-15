import { langFor } from "@/lib/copy";
import type { Metadata } from "next";
import TrackedLink from "@/components/TrackedLink";
import { getArmies, guestVisibleIds } from "@/lib/armies";
import { themeFor } from "@/lib/show-art";
import { BRAND } from "@/lib/brand";
import { getEvents, getLiveSeasons } from "@/lib/game";
import { publicClient } from "@/lib/seo";
import { isLocked, type GameEvent, type Season } from "@/lib/types";

// The front door: explain the game in one screen (pick, episode, points), put the next question
// right there, then how scoring works, the fan armies and the show tiles. Picks happen on /play/<show>.
export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const seasons = await getLiveSeasons(publicClient());
  const name = seasons[0]?.name;
  if (!name) return {};
  const title = `${name} Predictions: Who Will Win, Who Gets Evicted | ${BRAND.name}`;
  const others = seasons.slice(1).map((s) => s.name);
  const description = `Free ${name} prediction game. Call the eviction and the winner before it airs and see who fans back.${
    others.length ? ` Also ${others.join(", ")}.` : ""
  } No money, no betting.`;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: "/" },
    openGraph: { title, description },
    twitter: { title, description },
  };
}

type Card = {
  season: Season;
  open: GameEvent[];
  finale?: string;
};

// Shows that aren't live yet, shown greyed out so visitors know more is coming.
const UPCOMING = [
  { name: "Splitsvilla", when: "January" },
  { name: "Alliance S2", when: "14 Jan" },
];

function dayMonth(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
  });
}

function istDay(ms: number): string {
  return new Date(ms).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

// "LOCKS 9 PM TODAY", "LOCKS 8 PM TOMORROW", "LOCKS 8 PM SUN"
function lockLabel(iso: string): string {
  const d = new Date(iso);
  const time = d
    .toLocaleTimeString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
    .replace(":00", "")
    .replace(/\s?(am|pm)/i, (m) => ` ${m.trim().toUpperCase()}`);
  const now = Date.now();
  const day =
    istDay(d.getTime()) === istDay(now)
      ? "TODAY"
      : istDay(d.getTime()) === istDay(now + 86_400_000)
        ? "TOMORROW"
        : d
            .toLocaleDateString("en-IN", {
              timeZone: "Asia/Kolkata",
              weekday: "short",
            })
            .toUpperCase();
  return `LOCKS ${time} ${day}`;
}

// Same order the show page uses: soonest lock first, and a negative sort (-1..-99) pins a question
// into the soonest group.
function firstQuestion(open: GameEvent[]): GameEvent | undefined {
  const qs = open.filter((e) => e.kind !== "poll");
  if (!qs.length) return undefined;
  const earliest = Math.min(...qs.map((e) => new Date(e.lock_at).getTime()));
  const pinned = (e: GameEvent) => e.sort < 0 && e.sort > -100;
  const t = (e: GameEvent) =>
    pinned(e) ? earliest : new Date(e.lock_at).getTime();
  const s = (e: GameEvent) => (pinned(e) ? -e.sort : e.sort);
  return [...qs].sort((a, b) => t(a) - t(b) || s(a) - s(b))[0];
}

const FLOW = [
  {
    title: "You pick",
    sub: "before the episode",
    icon: (
      <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden>
        <rect
          x="12"
          y="3"
          width="20"
          height="38"
          rx="5"
          fill="none"
          stroke="#fbf4ff"
          strokeWidth="2.5"
        />
        <rect x="16" y="12" width="12" height="6" rx="2" fill="#e5007d" />
        <rect x="16" y="21" width="12" height="6" rx="2" fill="#46318f" />
        <circle
          cx="27"
          cy="16"
          r="6"
          fill="none"
          stroke="#ffb627"
          strokeWidth="2.5"
        />
      </svg>
    ),
  },
  {
    title: "Episode airs",
    sub: "your pick gets locked",
    icon: (
      <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden>
        <rect
          x="4"
          y="8"
          width="36"
          height="24"
          rx="4"
          fill="none"
          stroke="#fbf4ff"
          strokeWidth="2.5"
        />
        <path d="M18 15 L28 20 L18 25 Z" fill="#ffb627" />
        <path
          d="M14 38 H30"
          stroke="#fbf4ff"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    title: "You get points",
    sub: "if you were right",
    icon: (
      <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden>
        <path d="M13 6 H31 V16 A9 9 0 0 1 13 16 Z" fill="#ffb627" />
        <path
          d="M13 9 H7 A6 6 0 0 0 13 18 M31 9 H37 A6 6 0 0 1 31 18"
          fill="none"
          stroke="#ffb627"
          strokeWidth="2.5"
        />
        <rect x="19" y="25" width="6" height="8" fill="#ffb627" />
        <rect x="13" y="33" width="18" height="5" rx="2" fill="#ffb627" />
      </svg>
    ),
  },
];

export default async function Home() {
  const supabase = publicClient();
  const seasons = await getLiveSeasons(supabase);

  if (!seasons.length) {
    return (
      <div className="space-y-4 pt-6">
        <h1 className="font-display text-[2.9rem] font-extrabold leading-[0.92] tracking-[-0.035em]">
          Next game soon.
        </h1>
        <p className="max-w-[34ch] leading-snug text-muted">
          No show is live right now. Picks open as soon as the next one starts.
        </p>
      </div>
    );
  }

  const events = await getEvents(
    supabase,
    seasons.map((s) => s.id),
  );

  const cards: Card[] = seasons.map((season) => {
    const mine = events.filter((e) => e.season_id === season.id);
    const open = mine.filter((e) => !isLocked(e));
    const winner = mine.find((e) => e.kind === "winner" && !isLocked(e));
    return { season, open, finale: winner?.lock_at };
  });

  const { data: sp } = await supabase.rpc("season_players_week");
  const playersBySeason = new Map(
    ((sp ?? []) as { season_id: string; players: number }[]).map((r) => [
      r.season_id,
      Number(r.players),
    ]),
  );
  const now = Date.now();
  const DAY = 86_400_000;
  // Busiest shows first; among small ones, Hindi shows (most of the traffic) before Telugu and Tamil.
  const busy = (id: string) => playersBySeason.get(id) ?? 0;
  cards.sort(
    (a, b) =>
      (busy(b.season.id) >= 20 ? busy(b.season.id) : 0) -
        (busy(a.season.id) >= 20 ? busy(a.season.id) : 0) ||
      Number(langFor(b.season) === "hi") - Number(langFor(a.season) === "hi") ||
      busy(b.season.id) - busy(a.season.id),
  );

  const top = cards.find((c) => firstQuestion(c.open)) ?? cards[0]!;
  const hero = firstQuestion(top.open);
  const { data: weekly } = await supabase.rpc("weekly_players");
  const playing = typeof weekly === "number" ? weekly : 0;
  const showWord = /bigg boss/i.test(top.season.name)
    ? "Bigg Boss"
    : top.season.name;

  const allArmies = (await getArmies(supabase, top.season.id))
    .filter((r) => !r.evicted)
    .sort((a, b) => a.rank_now - b.rank_now);
  const visible = guestVisibleIds(allArmies);
  const armies = allArmies.filter((r) => visible.has(r.option_id));
  // The rest are shown locked: names and ranks unlock on the army page with a saved account.
  const lockedArmies = allArmies.filter((r) => !armies.includes(r)).slice(0, 3);

  const tileMeta = (c: Card) => {
    if (c.finale)
      return new Date(c.finale).getTime() - now < 8 * DAY
        ? "Finale week"
        : `Finale ${dayMonth(c.finale)}`;
    return "Every episode";
  };

  return (
    <div className="pb-2">
      <section
        aria-label="How Andaaza works"
        className="rounded-[26px] bg-[linear-gradient(160deg,#3a2290,#241552_70%)] px-4 pb-4 pt-5"
      >
        {playing >= 50 && (
          <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-[#1a0f3d] py-1.5 pl-2.5 pr-3.5">
            <span aria-hidden className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#2ee59d] opacity-60 motion-reduce:animate-none" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#2ee59d]" />
            </span>
            <span className="font-display text-[15px] font-extrabold text-marigold">
              {playing.toLocaleString("en-IN")}
            </span>
            <span className="text-[13px] font-bold">
              fans playing this week
            </span>
          </p>
        )}
        <h1 className="font-display text-[1.95rem] font-extrabold leading-[1.02] tracking-[-0.04em]">
          Guess what happens on {showWord}.{" "}
          <span className="text-marigold">Right guess = points.</span>
        </h1>

        <ol className="mt-4 grid grid-cols-[1fr_12px_1fr_12px_1fr] items-stretch">
          {FLOW.map((f, i) => (
            <li key={f.title} className="contents">
              {i > 0 && (
                <span
                  aria-hidden
                  className="self-center text-center text-sm font-black text-marigold"
                >
                  ›
                </span>
              )}
              <span className="flex flex-col items-center rounded-2xl bg-[#1a0f3d] px-1 pb-2.5 pt-2.5 text-center">
                {f.icon}
                <span className="mt-1.5 font-display text-[13.5px] font-extrabold leading-[1.1]">
                  {f.title}
                </span>
                <span className="mt-0.5 text-[10.5px] font-bold leading-tight text-muted">
                  {f.sub}
                </span>
              </span>
            </li>
          ))}
        </ol>
        <TrackedLink
          href="/how-to-play"
          name="home_howto"
          props={{ from: "flow" }}
          className="mt-2 block text-right text-[12.5px] font-extrabold text-marigold underline-offset-4 hover:underline"
        >
          How to play ›
        </TrackedLink>

        {hero && (
          <div className="mt-4 rounded-2xl bg-[#1a0f3d] px-3 py-3">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full bg-rani px-2.5 py-1 text-[11px] font-extrabold">
                {lockLabel(hero.lock_at)}
              </span>
            </div>
            <p className="mt-2 font-display text-[19px] font-extrabold leading-[1.1] tracking-[-0.02em]">
              {hero.title}
            </p>
          </div>
        )}

        <TrackedLink
          href={
            hero
              ? `/play/${top.season.slug}?q=${hero.id}`
              : `/play/${top.season.slug}`
          }
          name="home_play"
          props={{ show: top.season.slug, from: "hero" }}
          className="mt-4 flex h-[58px] items-center justify-center gap-2 rounded-2xl bg-rani font-display text-[19px] font-extrabold text-white shadow-[0_5px_0_#8c004c,0_10px_24px_rgba(229,0,125,0.45)] ring-2 ring-white/25 transition-transform active:translate-y-[3px] active:shadow-[0_2px_0_#8c004c]"
        >
          Make your first pick{" "}
          <span aria-hidden className="text-[22px] leading-none">
            ›
          </span>
        </TrackedLink>
        <p className="mt-2 text-center text-xs font-bold text-muted">
          Free. No sign-up. No money.
        </p>
      </section>

      {armies.length >= 2 && (
        <section aria-label="Fan armies" className="mt-6">
          <h2 className="font-display text-[21px] font-extrabold tracking-[-0.03em]">
            Join your fan army
          </h2>
          <p className="mt-0.5 text-[13.5px] font-semibold leading-snug text-muted">
            Pick your winner and you join their army. Your points help your army
            climb.
          </p>
          <div className="mt-2.5 flex gap-[7px]">
            {armies.map((a, i) => (
              <TrackedLink
                key={a.option_id}
                href={`/play/${top.season.slug}?join=${a.option_id}`}
                name="home_army"
                props={{ army: a.label }}
                className={`flex-1 rounded-[14px] px-1.5 py-2.5 text-center no-underline ${i === 0 ? "bg-marigold text-violet" : "bg-violet-2"}`}
              >
                <span aria-hidden className="block text-lg">
                  {i === 0 ? "👑" : "🛡️"}
                </span>
                <span className="block font-display text-[14px] font-extrabold leading-tight">
                  {a.label} Army
                </span>
                <span
                  className={`block text-[11px] font-extrabold ${i === 0 ? "" : "text-muted"}`}
                >
                  #{i + 1} · {a.fans} fans
                </span>
              </TrackedLink>
            ))}
          </div>
          {lockedArmies.length > 0 && (
            <>
              <div className="mt-[7px] flex gap-[7px]" aria-hidden>
                {lockedArmies.map((a, i) => (
                  <div
                    key={a.option_id}
                    className="flex-1 rounded-[14px] bg-violet-2/70 px-1.5 py-2.5 text-center"
                  >
                    <span className="block text-lg">🔒</span>
                    <span className="mx-auto mt-1 block h-3 w-16 rounded-full bg-white/20 blur-[3px]" />
                    <span className="mt-1 block text-[11px] font-extrabold text-muted">
                      #{armies.length + i + 1}
                    </span>
                  </div>
                ))}
              </div>
              <TrackedLink
                href={`/armies/${top.season.slug}`}
                name="home_army_locked"
                props={{ show: top.season.slug }}
                className="mt-2 block rounded-[14px] bg-marigold px-3 py-2.5 text-center font-display text-[14px] font-extrabold text-violet"
              >
                Where&apos;s your favourite? See every army ›
              </TrackedLink>
            </>
          )}
        </section>
      )}

      <section aria-label="Shows" className="mt-6">
        <h2 className="font-display text-[21px] font-extrabold tracking-[-0.03em]">
          Shows
        </h2>
        <div className="mt-2.5 grid grid-cols-3 gap-[7px]">
          {cards.map((c, i) => {
            const t = themeFor(c.season.slug, i);
            return (
              <TrackedLink
                key={c.season.id}
                href={`/play/${c.season.slug}`}
                name="home_play"
                props={{ show: c.season.slug, from: "tile" }}
                className="relative flex h-[74px] flex-col justify-end rounded-[14px] p-2.5 transition-transform active:scale-[0.97]"
                style={{
                  background: `linear-gradient(160deg, ${t.a}, ${t.b})`,
                }}
              >
                <span
                  aria-hidden
                  className="absolute left-2 top-2 h-2 w-2 rounded-full bg-[#2ee59d]"
                />
                <span className="font-display text-[13px] font-extrabold leading-[1.05] [text-shadow:0_1px_3px_rgba(0,0,0,.35)]">
                  {c.season.name}
                </span>
                <span className="mt-0.5 text-[10px] font-extrabold opacity-90">
                  {tileMeta(c)}
                </span>
              </TrackedLink>
            );
          })}
          {UPCOMING.map((u) => (
            <div
              key={u.name}
              className="flex h-[74px] flex-col justify-end rounded-[14px] bg-violet-2 p-2.5 opacity-60"
            >
              <span className="font-display text-[13px] font-extrabold leading-[1.05]">
                {u.name}
              </span>
              <span className="mt-0.5 text-[10px] font-extrabold">
                {u.when}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
