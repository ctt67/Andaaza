import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentAdmin, supabaseAdmin } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Insights", robots: { index: false } };

// The test's deciding metric: share of players who come back on a later day.
const RETURN_GOOD = 10;
const RETURN_KILL = 5;
const LAUNCH = "2026-12-10T16:45:00+05:30";

type Cohort = { f: string; players: number; back: number; d1: number; guests: number; back_guests: number };
type Source = { src: string; visitors: number; pickers: number; quiz: number; returned: number; signed: number };
type V2 = {
  cohorts: Cohort[];
  back_7d: { players: number; back: number };
  today: {
    players: number;
    new_players: number;
    returning: number;
    picks: number;
    poll_votes: number;
    quiz_started: number;
    quiz_done: number;
    quiz_avg: number | null;
    streak_1: number;
    streak_2: number;
    streak_3: number;
    best_streak: number;
  };
  sources: Source[];
  events: Record<string, { n: number; people: number }>;
  reach: { players: number; signed_in: number; emailable: number; push: number };
  armies: { show: string; top: { label: string; points: number; fans: number; evicted: boolean }[] }[];
  locked: { show: string; title: string; lock_at: string }[];
  upcoming: { show: string; next48: number; open_n: number; next_lock: string | null }[];
  quiz_days_left: number;
};

const RANGES: Record<string, { label: string; since: () => Date }> = {
  today: {
    label: "Today",
    since: () => new Date(`${new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)}T00:00:00+05:30`),
  },
  "7d": { label: "7 days", since: () => new Date(Date.now() - 7 * 24 * 3600 * 1000) },
  launch: { label: "Since launch", since: () => new Date(LAUNCH) },
};

const n = (v: number | null | undefined) => Number(v ?? 0);
const pctNum = (a: number, b: number) => (b > 0 ? Math.round((100 * a) / b) : 0);
const pct = (a: number, b: number) => (b > 0 ? `${pctNum(a, b)}%` : "–");

function ist(iso: string, withTime = true) {
  return new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    ...(withTime ? { hour: "numeric", minute: "2-digit", hour12: true } : {}),
  });
}
function dayLabel(d: string) {
  return new Date(`${d}T12:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

function Card({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-3xl bg-white/5 p-5">
      <div className="space-y-1">
        <h2 className="text-lg font-bold">{title}</h2>
        {note && <p className="text-xs leading-relaxed text-white/55">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Stat({ value, label, sub, tone }: { value: number | string; label: string; sub?: string; tone?: "good" | "bad" | "warn" }) {
  const c = tone === "good" ? "text-[#2ee59d]" : tone === "bad" ? "text-[#ff6b9d]" : tone === "warn" ? "text-[#ffb627]" : "";
  return (
    <div className="rounded-2xl bg-black/30 px-3.5 py-3">
      <p className={`text-2xl font-black tabular-nums ${c}`}>{value}</p>
      <p className="text-xs font-semibold text-white/70">{label}</p>
      {sub && <p className="pt-0.5 text-[11px] text-white/45">{sub}</p>}
    </div>
  );
}

function Funnel({ steps }: { steps: { label: string; value: number }[] }) {
  const top = Math.max(1, steps[0]?.value ?? 1);
  return (
    <div className="space-y-1.5">
      {steps.map((s, i) => (
        <div key={s.label} className="grid grid-cols-[6.5rem_1fr_4.5rem] items-center gap-2 text-xs">
          <span className="text-white/70">{s.label}</span>
          <span className="relative h-4 overflow-hidden rounded-full bg-black/30">
            <span className="absolute inset-y-0 left-0 rounded-full bg-[#e5007d]" style={{ width: `${Math.max(2, (100 * s.value) / top)}%` }} />
          </span>
          <span className="text-right tabular-nums text-white/85">
            {s.value}
            {i > 0 && <span className="text-white/45"> · {pct(s.value, steps[i - 1].value)}</span>}
          </span>
        </div>
      ))}
    </div>
  );
}

function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  if (!rows.length) return <p className="text-sm text-white/55">Nothing yet.</p>;
  return (
    <div className="-mx-1 overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="text-xs text-white/50">
            {head.map((h, i) => (
              <th key={h} className={`px-1 pb-2 font-semibold ${i ? "text-right" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-white/10">
              {r.map((c, j) => (
                <td key={j} className={`px-1 py-1.5 ${j ? "text-right tabular-nums" : "max-w-[14rem] truncate"}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function InsightsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const admin = await currentAdmin();
  if (!admin) redirect("/admin");

  const { range: rangeParam } = await searchParams;
  const range = rangeParam && RANGES[rangeParam] ? rangeParam : "7d";
  const since = RANGES[range].since();

  const { data, error } = await supabaseAdmin().rpc("insights_v2", { p_since: since.toISOString() });
  const d = data as V2 | null;
  if (error || !d) {
    return (
      <div className="space-y-4">
        <h1 className="text-3xl font-black">Insights</h1>
        <p className="text-sm text-white/70">Couldn&apos;t load insights{error ? `: ${error.message}` : ""}.</p>
      </div>
    );
  }

  const back = pctNum(n(d.back_7d.back), n(d.back_7d.players));
  const tone = n(d.back_7d.players) < 20 ? "warn" : back >= RETURN_GOOD ? "good" : back < RETURN_KILL ? "bad" : "warn";
  const verdict =
    n(d.back_7d.players) < 20
      ? "Too few players yet to judge."
      : back >= RETURN_GOOD
        ? "Players are coming back. This has pull."
        : back < RETURN_KILL
          ? `Under ${RETURN_KILL}%: no pull yet. Judge again once the quiz and streak have run a few days.`
          : `Between ${RETURN_KILL}% and ${RETURN_GOOD}%: some pull, not enough yet.`;

  const ev = (k: string) => n(d.events[k]?.people);
  const t = d.today;
  const totals = d.sources.reduce(
    (a, s) => ({
      visitors: a.visitors + n(s.visitors),
      pickers: a.pickers + n(s.pickers),
      quiz: a.quiz + n(s.quiz),
      returned: a.returned + n(s.returned),
      signed: a.signed + n(s.signed),
    }),
    { visitors: 0, pickers: 0, quiz: 0, returned: 0, signed: 0 },
  );

  return (
    <div className="space-y-5 pb-10">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-3xl font-black">Insights</h1>
        <nav className="flex gap-1 rounded-full bg-white/5 p-1 text-xs font-bold">
          {Object.entries(RANGES).map(([k, r]) => (
            <Link key={k} href={`/admin/insights?range=${k}`} className={`rounded-full px-3 py-1.5 ${k === range ? "bg-white text-black" : "text-white/70"}`}>
              {r.label}
            </Link>
          ))}
        </nav>
      </header>

      <Card
        title="1. Do players come back?"
        note="The test's deciding number. A player comes back if they pick, vote or play the quiz on any later day than their first. Last 7 days of first-time players, today excluded."
      >
        <div className="grid grid-cols-2 gap-2">
          <Stat value={pct(n(d.back_7d.back), n(d.back_7d.players))} label="came back" sub={`${n(d.back_7d.back)} of ${n(d.back_7d.players)} players`} tone={tone} />
          <Stat value={`${RETURN_KILL}% / ${RETURN_GOOD}%`} label="no pull / good" sub="the bars we set" />
        </div>
        <p className="text-sm font-semibold">{verdict}</p>
        <Table
          head={["First played", "Players", "Next day", "Any later day", "Guests"]}
          rows={d.cohorts.map((c) => [
            dayLabel(c.f),
            n(c.players),
            c.f >= new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10) ? "pending" : pct(n(c.d1), n(c.players)),
            c.f >= new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10) ? "pending" : `${n(c.back)} · ${pct(n(c.back), n(c.players))}`,
            pct(n(c.guests), n(c.players)),
          ])}
        />
      </Card>

      <Card title="2. Today" note="IST day so far. Streaks count anyone who picked, voted or played the quiz today.">
        <div className="grid grid-cols-3 gap-2">
          <Stat value={n(t.players)} label="players" sub={`${n(t.new_players)} new · ${n(t.returning)} returning`} />
          <Stat value={n(t.picks)} label="picks" sub={`${n(t.poll_votes)} poll votes`} />
          <Stat
            value={n(t.quiz_done)}
            label="finished quiz"
            sub={`${n(t.quiz_started)} started${t.quiz_avg !== null ? ` · avg ${t.quiz_avg}/5` : ""}`}
          />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Stat value={n(t.streak_1)} label="day 1 streaks" />
          <Stat value={n(t.streak_2)} label="day 2 streaks" />
          <Stat value={n(t.streak_3)} label="day 3+ streaks" sub={`best: day ${n(t.best_streak)}`} />
        </div>
      </Card>

      <Card title={`3. Where players come from · ${RANGES[range].label}`} note="Visitors by first source, and how far each got.">
        <Funnel
          steps={[
            { label: "Visitors", value: totals.visitors },
            { label: "Made a pick", value: totals.pickers },
            { label: "Came back", value: totals.returned },
          ]}
        />
        <Table
          head={["Source", "Visitors", "Picked", "Quiz", "Came back", "Signed in"]}
          rows={d.sources.map((s) => [
            s.src,
            n(s.visitors),
            `${n(s.pickers)} · ${pct(n(s.pickers), n(s.visitors))}`,
            n(s.quiz),
            n(s.returned),
            n(s.signed),
          ])}
        />
      </Card>

      <Card title="4. Can we reach them?" note="Everyone we could tell about a result. Guests can only be reached through the WhatsApp channel.">
        <div className="grid grid-cols-2 gap-2">
          <Stat value={n(d.reach.players)} label="players ever" />
          <Stat value={n(d.reach.emailable)} label="get result emails" sub={`${pct(n(d.reach.emailable), n(d.reach.players))} of players`} tone={n(d.reach.emailable) < 50 ? "bad" : undefined} />
          <Stat value={n(d.reach.signed_in)} label="signed in" sub={`${ev("signin_done")} in ${RANGES[range].label.toLowerCase()}`} />
          <Stat value={n(d.reach.push)} label="push subscribers" />
        </div>
        <Table
          head={[`Taps · ${RANGES[range].label}`, "People"]}
          rows={[
            ["WhatsApp channel", ev("wa_channel")],
            ["Instagram", ev("ig_follow")],
            ["Shared a pick on WhatsApp", ev("pick_wa")],
            ["Shared a quiz score", ev("quiz_share")],
          ]}
        />
      </Card>

      <Card title="5. Fan armies" note="Top armies per show by points. Shows with no fans yet are skipped.">
        {d.armies
          .filter((a) => a.top.some((x) => n(x.fans) > 0))
          .map((a) => (
            <div key={a.show} className="space-y-1">
              <p className="text-sm font-bold text-white/80">{a.show}</p>
              <Table
                head={["Army", "Points", "Fans"]}
                rows={a.top.map((x) => [`${x.label}${x.evicted ? " (out)" : ""}`, n(x.points), n(x.fans)])}
              />
            </div>
          ))}
      </Card>

      <Card title="6. To do" note="Questions waiting for a result, what locks next, and how long the quiz bank lasts.">
        {d.locked.length > 0 ? (
          <Table head={["Waiting for a result", "Locked"]} rows={d.locked.map((l) => [`${l.show}: ${l.title}`, ist(l.lock_at)])} />
        ) : (
          <p className="text-sm text-white/70">Every locked question is settled.</p>
        )}
        <Table
          head={["Show", "Open", "Lock in 48h", "Next lock"]}
          rows={d.upcoming.map((u) => [u.show, n(u.open_n), n(u.next48), u.next_lock ? ist(u.next_lock) : "none"])}
        />
        <p className={`text-sm font-semibold ${n(d.quiz_days_left) < 5 ? "text-[#ff6b9d]" : "text-white/70"}`}>
          Quiz questions scheduled for {n(d.quiz_days_left)} more {n(d.quiz_days_left) === 1 ? "day" : "days"}.
        </p>
      </Card>
    </div>
  );
}
