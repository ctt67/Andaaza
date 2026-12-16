import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentAdmin, supabaseAdmin } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Insights", robots: { index: false } };

const LAUNCH = "2026-12-10T16:45:00+05:30";
const RETURN_GOOD = 10;
const RETURN_KILL = 5;

type Insights = {
  visitors: number;
  new_visitors: number;
  views: number;
  returning: number;
  pickers_tracked: number;
  pickers: number;
  pickers_signed_in: number;
  picks: number;
  signin_clicks: number;
  signins: number;
  new_accounts: number;
  sharers: number;
  shares: number;
  share_visits: number;
  leagues_created: number;
  league_joins: number;
  double_downs: number;
  reminders: number;
  reveals: number;
  challenge_opens: number;
  mobile_share: number | null;
  sources: { src: string; visitors: number; pickers: number; signins: number; sharers: number }[];
  shares_by: { kind: string; channel: string; n: number }[];
  daily: { day: string; visitors: number; pickers: number; shares: number }[];
  hourly: { hour: string; visitors: number; pickers: number }[];
  pages: { path: string; views: number; people: number }[];
  questions: { title: string; status: string; lock_at: string; signed_in: number; guests: number; doubled: number }[];
  actions: { name: string; total: number; people: number }[];
  recent: { name: string; src: string; is_guest: boolean | null; at: string; detail: string }[];
};

type Extra = {
  retention: {
    pickers_over_1_day: number; picked_on_2plus_days: number; with_result: number; with_result_over_1_day: number;
    visited_after_result: number; picked_after_result: number; signed_in_with_result: number; signed_in_picked_after: number;
    guest_with_result: number; guest_picked_after: number;
  };
  signin: {
    bar_opened: number; stakes_tap: number; google_tap: number; inapp_block: number; open_chrome: number;
    username_chosen: number; username_start: number; username_fail: number; done_google: number; done_username: number;
    username_login: number; username_login_fail: number; new_username_accounts: number; with_results_email: number;
  };
  after_pick: { next_pick: number; whatsapp: number; result_reminder: number; poll_voters: number; picks_per_picker: number | null; push_asked?: number; push_on?: number; push_subscribers?: number };
  ad: { people: number; pickers: number; picks: number; tried_signin: number; signed_in: number };
};


const ACTION_NAMES: Record<string, string> = {
  page_view: "Page views",
  pick: "Picks (incl. changes)",
  signin_click: "Tapped sign in",
  signin_done: "Finished sign in",
  share: "Share taps",
  double_down: "Double Down toggles",
  remind: "Remind me taps",
  reveal_view: "Saw a result popup",
  challenge_open: "Opened a challenge link",
  league_create: "Created a league",
  league_join: "Joined a league",
  hero_tap: "Tapped a name in the hero",
  army_tap: "Tapped the fan army",
  signin_inapp: "Sign-in tap in an app browser",
  inapp_open: "Tapped Open in Chrome",
  inapp_copy: "Copied link for browser",
  picks_imported: "Picks carried into browser",
  name_change: "Changed their name",
  kaccha_bar_open: "Opened the sign-in bar",
  stakes_signin: "Tapped sign in on the points line",
  username_choose: "Chose username sign-up",
  username_signup_start: "Started username sign-up",
  username_signup_fail: "Username sign-up failed",
  username_login: "Logged in with username",
  username_login_fail: "Username log-in failed",
  next_pick: "Tapped Next pick",
  pick_wa: "Shared a pick on WhatsApp",
  remind_result: "Set a result reminder",
  poll_vote: "Voted in the daily poll",
  push_ask: "Tapped Notify me",
  push_on: "Turned on notifications",
  push_denied: "Blocked notifications",
  push_error: "Notifications failed to turn on",
  wa_channel: "Tapped the WhatsApp channel",
  quiz_open: "Opened the quiz",
  quiz_answer: "Answered a quiz question",
  quiz_done: "Finished the quiz",
  quiz_share: "Shared a quiz score",
  quiz_teaser: "Tapped the quiz card",
  quiz_to_picks: "Went from quiz to picks",
  ig_follow: "Tapped Instagram",
  pick_sheet: "Saw the pick sheet",
  sheet_next: "Tapped Next on the pick sheet",
  q_tab: "Switched question tab",
  home_play: "Tapped a show tile",
  army_out_banner: "Tapped the army-out banner",
};

const FEED_NAMES: Record<string, string> = {
  page_view: "Viewed",
  pick: "Picked",
  signin_click: "Tapped sign in",
  signin_done: "Signed in",
  share: "Shared on",
  double_down: "Toggled Double Down",
  remind: "Set a reminder",
  reveal_view: "Saw a result",
  challenge_open: "Opened a challenge",
  league_create: "Created a league",
  league_join: "Joined a league",
  hero_tap: "Tapped",
  army_tap: "Tapped army",
  signin_inapp: "Hit app-browser sign-in block",
  inapp_open: "Opened in Chrome",
  inapp_copy: "Copied link for browser",
  picks_imported: "Carried picks over",
  name_change: "Changed name",
  kaccha_bar_open: "Opened sign-in bar",
  stakes_signin: "Tapped sign in on points line",
  username_choose: "Chose username",
  username_signup_start: "Started username sign-up",
  username_signup_fail: "Username sign-up failed",
  username_login: "Logged in with username",
  username_login_fail: "Username log-in failed",
  next_pick: "Tapped Next pick",
  pick_wa: "Shared pick on WhatsApp",
  remind_result: "Set result reminder",
  poll_vote: "Voted in poll",
  push_ask: "Tapped Notify me",
  push_on: "Turned on notifications",
  push_denied: "Blocked notifications",
  push_error: "Notifications failed",
  wa_channel: "Opened WhatsApp channel",
};


type Cohort = { f: string; players: number; back: number; d1: number; guests: number; back_guests: number };
type Source2 = { src: string; visitors: number; pickers: number; quiz: number; returned: number; signed: number };
type V2 = {
  cohorts: Cohort[];
  back_7d: { players: number; back: number };
  today: {
    players: number; new_players: number; returning: number; picks: number; poll_votes: number;
    quiz_started: number; quiz_done: number; quiz_avg: number | null;
    streak_1: number; streak_2: number; streak_3: number; best_streak: number;
  };
  sources: Source2[];
  events: Record<string, { n: number; people: number }>;
  reach: { players: number; signed_in: number; emailable: number; push: number };
  armies: { show: string; top: { label: string; points: number; fans: number; evicted: boolean }[] }[];
  locked: { show: string; title: string; lock_at: string }[];
  upcoming: { show: string; next48: number; open_n: number; next_lock: string | null }[];
  quiz_days_left: number;
};
type Game = {
  tiers: { tier: string; picks: number; settled: number; right: number }[];
  double_down: { picks: number; won: number; lost: number };
  changed_picks: number;
  army_switches: number;
  quiz_days: { day: string; started: number; done: number; avg: number | null }[];
  quiz_questions: { q: string; level: string; answered: number; right: number }[];
  quiz_scores: Record<string, number>;
  streaks: Record<string, number>;
  polls: { show: string; title: string; votes: number; lock_at: string }[];
  top_players: { name: string; points: number; correct: number; guest: boolean }[];
  guests_on_board: number;
  daily_points: Record<string, number>;
  emails_by_day: { day: string; n: number }[];
  pushes: number;
  storage: { db: string; db_bytes: number; events_rows: number; events_size: string; oldest_event: string | null };
};

const RANGES: Record<string, { label: string; since: () => Date }> = {
  today: {
    label: "Today",
    since: () => new Date(`${new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)}T00:00:00+05:30`),
  },
  "24h": { label: "24h", since: () => new Date(Date.now() - 24 * 3600 * 1000) },
  "7d": { label: "7 days", since: () => new Date(Date.now() - 7 * 24 * 3600 * 1000) },
  launch: { label: "Since launch", since: () => new Date(LAUNCH) },
};

const SECTIONS = [
  ["retention", "Retention"],
  ["today", "Today"],
  ["growth", "Traffic"],
  ["sources", "Sources"],
  ["game", "Game"],
  ["quiz", "Quiz & streaks"],
  ["signin", "Sign-in & reach"],
  ["armies", "Armies"],
  ["ops", "To do & ops"],
  ["raw", "Raw"],
] as const;

const TIER: Record<string, string> = { leader: "Leader (50)", race: "In the race (75)", dark: "Dark horse (100)", none: "Before tiers" };
const LEVEL: Record<string, string> = { easy: "Easy", medium: "Tricky", hard: "Curveball" };

const n = (v: number | null | undefined) => Number(v ?? 0);
const pctNum = (a: number, b: number) => (b > 0 ? Math.round((100 * a) / b) : 0);
const pct = (a: number, b: number) => (b > 0 ? `${pctNum(a, b)}%` : "–");
const todayIST = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

function ist(iso: string) {
  return new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
}
function dayLabel(d: string) {
  return new Date(`${d}T12:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

function Section({ id, title, note, open = true, children }: { id: string; title: string; note?: string; open?: boolean; children: React.ReactNode }) {
  return (
    <details id={id} open={open} className="group scroll-mt-16 rounded-3xl bg-white/5">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-5 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="block text-lg font-bold">{title}</span>
          {note && <span className="block pt-0.5 text-xs leading-relaxed text-white/55">{note}</span>}
        </span>
        <span className="shrink-0 text-white/40 transition-transform group-open:rotate-180">▾</span>
      </summary>
      <div className="space-y-4 px-5 pb-5">{children}</div>
    </details>
  );
}

function Sub({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-black uppercase tracking-[0.08em] text-white/45">{title}</p>
      {children}
    </div>
  );
}

function Grid({ children, cols = 2 }: { children: React.ReactNode; cols?: 2 | 3 | 4 }) {
  const c = cols === 4 ? "grid-cols-2 sm:grid-cols-4" : cols === 3 ? "grid-cols-3" : "grid-cols-2";
  return <div className={`grid gap-2 ${c}`}>{children}</div>;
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
        <div key={s.label} className="grid grid-cols-[7.5rem_1fr_5rem] items-center gap-2 text-xs">
          <span className="text-white/70">{s.label}</span>
          <span className="relative h-4 overflow-hidden rounded-full bg-black/30">
            <span className="absolute inset-y-0 left-0 rounded-full bg-[#e5007d]" style={{ width: `${Math.max(1.5, (100 * s.value) / top)}%` }} />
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

function Bars({ rows, label, a = "visitors", b = "picked" }: { rows: { key: string; a: number; b: number }[]; label: (k: string) => string; a?: string; b?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.a));
  if (!rows.length) return <p className="text-sm text-white/55">No data yet.</p>;
  return (
    <div className="space-y-1.5">
      {rows.map((r) => (
        <div key={r.key} className="grid grid-cols-[4.5rem_1fr_4rem] items-center gap-2 text-xs">
          <span className="tabular-nums text-white/60">{label(r.key)}</span>
          <span className="relative h-4 overflow-hidden rounded-full bg-black/30">
            <span className="absolute inset-y-0 left-0 rounded-full bg-white/25" style={{ width: `${(100 * r.a) / max}%` }} />
            <span className="absolute inset-y-0 left-0 rounded-full bg-[#e5007d]" style={{ width: `${(100 * r.b) / max}%` }} />
          </span>
          <span className="text-right tabular-nums text-white/80">
            {r.a} / {r.b}
          </span>
        </div>
      ))}
      <p className="flex gap-4 pt-1 text-[11px] text-white/50">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-white/25" /> {a}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#e5007d]" /> {b}
        </span>
      </p>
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
                <td key={j} className={`px-1 py-1.5 ${j ? "text-right tabular-nums" : "max-w-[16rem] truncate"}`}>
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
  const since = RANGES[range].since().toISOString();
  const rl = RANGES[range].label;

  const db = supabaseAdmin();
  const [r1, r2, r3, r4] = await Promise.all([
    db.rpc("insights_v2", { p_since: since }),
    db.rpc("insights_game", { p_since: since }),
    db.rpc("insights", { p_since: since }),
    db.rpc("insights_extra", { p_since: since }),
  ]);
  const v = r1.data as V2 | null;
  const g = r2.data as Game | null;
  const d = r3.data as Insights | null;
  const x = r4.data as Extra | null;
  const failed = [r1, r2, r3, r4].map((r) => r.error?.message).filter(Boolean);

  if (!v || !g || !d || !x) {
    return (
      <div className="space-y-4">
        <h1 className="text-3xl font-black">Insights</h1>
        <p className="rounded-xl bg-red-500/20 p-3 text-sm text-red-200">Couldn&apos;t load: {failed.join("; ") || "no data"}.</p>
      </div>
    );
  }

  const back = pctNum(n(v.back_7d.back), n(v.back_7d.players));
  const enough = n(v.back_7d.players) >= 20;
  const tone = !enough ? "warn" : back >= RETURN_GOOD ? "good" : back < RETURN_KILL ? "bad" : "warn";
  const verdict = !enough
    ? "Too few players yet to judge."
    : back >= RETURN_GOOD
      ? "Players are coming back. This has pull."
      : back < RETURN_KILL
        ? `Under ${RETURN_KILL}%: no pull yet. Quiz and streaks started 13 Dec, so judge again from Wednesday.`
        : `Between ${RETURN_KILL}% and ${RETURN_GOOD}%: some pull, not enough yet.`;
  const t = v.today;
  const ev = (k: string) => n(v.events[k]?.people);
  const totals = v.sources.reduce(
    (a, s) => ({ visitors: a.visitors + n(s.visitors), pickers: a.pickers + n(s.pickers), returned: a.returned + n(s.returned) }),
    { visitors: 0, pickers: 0, returned: 0 },
  );
  const scoreTotal = Object.values(g.quiz_scores).reduce((a, b) => a + n(b), 0);
  const today = todayIST();

  return (
    <div className="space-y-4 pb-10">
      <header className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="text-3xl font-black">Insights</h1>
          <Link prefetch={false} href="/admin" className="text-sm font-bold text-white/60 hover:text-white">
            Admin ›
          </Link>
        </div>
        <nav className="flex gap-1 rounded-full bg-white/5 p-1 text-xs font-bold" aria-label="Range">
          {Object.entries(RANGES).map(([k, r]) => (
            <Link prefetch={false} key={k} href={`/admin/insights?range=${k}`} className={`flex-1 rounded-full px-3 py-1.5 text-center ${k === range ? "bg-white text-black" : "text-white/70"}`}>
              {r.label}
            </Link>
          ))}
        </nav>
        <p className="text-[11px] text-white/45">
          Range applies to traffic, sources, sign-in and taps. Retention, today and to-dos ignore it. Test accounts are left out. Reload to refresh.
        </p>
      </header>

      <Grid cols={4}>
        <Stat value={pct(n(v.back_7d.back), n(v.back_7d.players))} label="came back (7d)" tone={tone} />
        <Stat value={n(t.players)} label="players today" sub={`${n(t.returning)} returning`} />
        <Stat value={n(d.visitors)} label={`visitors · ${rl}`} sub={`${n(d.pickers)} picked`} />
        <Stat value={n(v.reach.emailable)} label="reachable by email" sub={`of ${n(v.reach.players)} players`} tone={n(v.reach.emailable) < 50 ? "bad" : undefined} />
      </Grid>

      <nav className="sticky top-0 z-10 -mx-5 flex gap-1.5 overflow-x-auto bg-[#241552]/95 px-5 py-2 text-xs font-bold backdrop-blur [scrollbar-width:none]" aria-label="Sections">
        {SECTIONS.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="shrink-0 rounded-full bg-white/10 px-3 py-1.5 text-white/80 hover:bg-white/20">
            {label}
          </a>
        ))}
      </nav>

      <Section id="retention" title="Retention: do players come back?" note={`The deciding number. Back = any pick, vote or quiz on a later day than the first. Bars: under ${RETURN_KILL}% no pull, ${RETURN_GOOD}%+ good.`}>
        <Grid>
          <Stat value={pct(n(v.back_7d.back), n(v.back_7d.players))} label="came back, last 7 days" sub={`${n(v.back_7d.back)} of ${n(v.back_7d.players)} first-time players, today excluded`} tone={tone} />
          <Stat value={pct(n(x.retention.picked_after_result), n(x.retention.with_result_over_1_day))} label="picked again after a result" sub={`${n(x.retention.picked_after_result)} of ${n(x.retention.with_result_over_1_day)} with a result over a day old`} />
        </Grid>
        <p className="text-sm font-semibold">{verdict}</p>
        <Sub title="By first day">
          <Table
            head={["First played", "Players", "Next day", "Any later day", "Guests"]}
            rows={v.cohorts.map((c) => [
              dayLabel(c.f),
              n(c.players),
              c.f >= today ? "pending" : `${n(c.d1)} · ${pct(n(c.d1), n(c.players))}`,
              c.f >= today ? "pending" : `${n(c.back)} · ${pct(n(c.back), n(c.players))}`,
              pct(n(c.guests), n(c.players)),
            ])}
          />
        </Sub>
        <Sub title="After a result (all time)">
          <Grid cols={3}>
            <Stat value={n(x.retention.visited_after_result)} label="visited after a result" sub={`of ${n(x.retention.with_result)} with any result`} />
            <Stat value={`${n(x.retention.signed_in_picked_after)}/${n(x.retention.signed_in_with_result)}`} label="signed in: picked again" />
            <Stat value={`${n(x.retention.guest_picked_after)}/${n(x.retention.guest_with_result)}`} label="guests: picked again" />
          </Grid>
          <Stat value={pct(n(x.retention.picked_on_2plus_days), n(x.retention.pickers_over_1_day))} label="picked on 2+ days" sub={`${n(x.retention.picked_on_2plus_days)} of ${n(x.retention.pickers_over_1_day)} pickers older than a day`} />
        </Sub>
      </Section>

      <Section id="today" title="Today" note="IST day so far.">
        <Grid cols={3}>
          <Stat value={n(t.players)} label="players" sub={`${n(t.new_players)} new · ${n(t.returning)} returning`} />
          <Stat value={n(t.picks)} label="picks" sub={`${n(t.poll_votes)} poll votes`} />
          <Stat value={n(t.quiz_done)} label="finished quiz" sub={`${n(t.quiz_started)} started${t.quiz_avg !== null ? ` · avg ${t.quiz_avg}/5` : ""}`} />
        </Grid>
        <Grid cols={3}>
          <Stat value={n(t.streak_1)} label="day 1 streaks" />
          <Stat value={n(t.streak_2)} label="day 2 streaks" />
          <Stat value={n(t.streak_3)} label="day 3+ streaks" sub={`best: day ${n(t.best_streak)}`} />
        </Grid>
        <Sub title="Last 24 hours by hour (IST)">
          <Bars
            rows={d.hourly.map((h) => ({ key: h.hour, a: n(h.visitors), b: n(h.pickers) }))}
            label={(k) => {
              const hr = Number(k.slice(11, 13));
              return `${k.slice(8, 10)}, ${hr % 12 || 12}${hr < 12 ? "am" : "pm"}`;
            }}
          />
        </Sub>
      </Section>

      <Section id="growth" title={`Traffic · ${rl}`} note="Visitors are counted per browser.">
        <Grid cols={3}>
          <Stat value={n(d.visitors)} label="visitors" sub={`${n(d.new_visitors)} new · ${n(d.mobile_share)}% phones`} />
          <Stat value={n(d.views)} label="page views" />
          <Stat value={n(d.returning)} label="came back another day" sub={`${pct(n(d.returning), n(d.visitors))} of visitors`} />
          <Stat value={n(d.pickers)} label="made a pick" sub={`${pct(n(d.pickers), n(d.visitors))} of visitors · ${n(d.picks)} picks`} />
          <Stat value={n(d.new_accounts)} label="new accounts" sub={`${pct(n(d.signins), n(d.signin_clicks))} of sign-in taps finish`} />
          <Stat value={n(d.share_visits)} label="visits from shared links" sub={`${n(d.sharers)} sharers`} />
        </Grid>
        <Sub title="Funnel">
          <Funnel
            steps={[
              { label: "Visited", value: n(d.visitors) },
              { label: "Made a pick", value: n(d.pickers_tracked) },
              { label: "Tapped sign in", value: n(d.signin_clicks) },
              { label: "Signed in", value: n(d.signins) },
            ]}
          />
        </Sub>
        <Sub title="By day">
          <Bars rows={d.daily.map((r) => ({ key: r.day, a: n(r.visitors), b: n(r.pickers) }))} label={(k) => dayLabel(k).replace(/^\w+, /, "")} />
        </Sub>
        <Sub title="Top pages">
          <Table head={["Page", "Views", "People"]} rows={d.pages.map((p) => [p.path, n(p.views), n(p.people)])} />
        </Sub>
      </Section>

      <Section id="sources" title={`Sources · ${rl}`} note="First visit decides the source. Tag every link you post with ?s=name so it shows here.">
        <Funnel
          steps={[
            { label: "Visitors", value: totals.visitors },
            { label: "Made a pick", value: totals.pickers },
            { label: "Came back", value: totals.returned },
          ]}
        />
        <Table
          head={["Source", "Visitors", "Picked", "Quiz", "Back", "Signed in"]}
          rows={v.sources.map((s) => [s.src, n(s.visitors), `${n(s.pickers)} · ${pct(n(s.pickers), n(s.visitors))}`, n(s.quiz), n(s.returned), n(s.signed)])}
        />
        <Sub title="Instagram ad (?s=ig_ad)">
          <Grid cols={4}>
            <Stat value={n(x.ad.people)} label="ad visitors" />
            <Stat value={n(x.ad.pickers)} label="made a pick" sub={`${pct(n(x.ad.pickers), n(x.ad.people))} · ${n(x.ad.picks)} picks`} />
            <Stat value={n(x.ad.tried_signin)} label="tried sign-in" sub={pct(n(x.ad.tried_signin), n(x.ad.pickers))} />
            <Stat value={n(x.ad.signed_in)} label="signed in" sub={pct(n(x.ad.signed_in), n(x.ad.tried_signin))} />
          </Grid>
        </Sub>
        <Sub title="Older source breakdown (incl. shares)">
          <Table head={["Source", "Visitors", "Picked", "Signed in", "Shared"]} rows={d.sources.map((s) => [s.src, n(s.visitors), n(s.pickers), n(s.signins), n(s.sharers)])} />
        </Sub>
      </Section>

      <Section id="game" title="Game: picks, tiers, Double Down, polls" note={`Picks made in ${rl.toLowerCase()} unless noted.`}>
        <Sub title="Picks by tier (frozen at pick time)">
          <Table
            head={["Tier", "Picks", "Settled", "Right", "Hit rate"]}
            rows={g.tiers.map((r) => [TIER[r.tier] ?? r.tier, n(r.picks), n(r.settled), n(r.right), pct(n(r.right), n(r.settled))])}
          />
        </Sub>
        <Grid cols={4}>
          <Stat value={x.after_pick.picks_per_picker ?? 0} label="picks per picker" />
          <Stat value={n(g.changed_picks)} label="changed picks" />
          <Stat value={n(g.army_switches)} label="army switches" sub="all time" />
          <Stat value={`${n(g.double_down.won)}/${n(g.double_down.lost)}`} label="Double Down won/lost" sub={`${n(g.double_down.picks)} doubled, all time`} />
        </Grid>
        <Sub title="After a pick">
          <Grid cols={3}>
            <Stat value={n(x.after_pick.next_pick)} label="tapped Next pick" />
            <Stat value={n(x.after_pick.whatsapp)} label="shared pick on WhatsApp" />
            <Stat value={n(x.after_pick.poll_voters)} label="voted in a poll" />
          </Grid>
        </Sub>
        <Sub title="Picks per question (live shows, all time)">
          <Table head={["Question", "Signed in", "Guests", "x2"]} rows={d.questions.map((q) => [q.title, n(q.signed_in), n(q.guests), n(q.doubled)])} />
        </Sub>
        <Sub title="Daily polls">
          <Table head={["Poll", "Votes", "Closes"]} rows={g.polls.map((p) => [`${p.show}: ${p.title}`, n(p.votes), ist(p.lock_at)])} />
        </Sub>
      </Section>

      <Section id="quiz" title="Quiz & streaks" note="Quiz and streaks started 13 Dec.">
        <Sub title="Quiz by day">
          <Table head={["Day", "Started", "Finished", "Avg /5"]} rows={g.quiz_days.map((q) => [dayLabel(q.day), n(q.started), `${n(q.done)} · ${pct(n(q.done), n(q.started))}`, q.avg ?? "–"])} />
        </Sub>
        <Sub title="Scores, last 7 days">
          <Grid cols={3}>
            {[5, 4, 3, 2, 1, 0].map((s) => (
              <Stat key={s} value={n(g.quiz_scores[String(s)])} label={`${s}/5`} sub={pct(n(g.quiz_scores[String(s)]), scoreTotal)} />
            ))}
          </Grid>
        </Sub>
        <Sub title="Question difficulty, last 7 days">
          <Table
            head={["Question", "Level", "Answered", "Right"]}
            rows={g.quiz_questions.map((q) => [q.q, LEVEL[q.level] ?? q.level, n(q.answered), pct(n(q.right), n(q.answered))])}
          />
        </Sub>
        <Sub title="Best streak per player (all time)">
          <Grid cols={4}>
            {["1", "2", "3-6", "7+"].map((b) => (
              <Stat key={b} value={n(g.streaks[b])} label={`day ${b}`} />
            ))}
          </Grid>
        </Sub>
        <Sub title={`Bonus points handed out · ${rl}`}>
          <Grid cols={3}>
            <Stat value={n(g.daily_points.quiz)} label="quiz points" />
            <Stat value={n(g.daily_points.streak)} label="streak bonus" />
            <Stat value={n(g.daily_points.dle)} label="Bigg Boss-dle (retired)" />
          </Grid>
        </Sub>
      </Section>

      <Section id="signin" title="Sign-in & reach" note="Who we can contact, and where sign-in drops off.">
        <Grid cols={4}>
          <Stat value={n(v.reach.players)} label="players ever" />
          <Stat value={n(v.reach.signed_in)} label="signed in" />
          <Stat value={n(v.reach.emailable)} label="get result emails" sub={pct(n(v.reach.emailable), n(v.reach.players))} />
          <Stat value={n(v.reach.push)} label="push subscribers" />
        </Grid>
        <Sub title={`Taps · ${rl}`}>
          <Table
            head={["Action", "People"]}
            rows={[
              ["WhatsApp channel", ev("wa_channel")],
              ["Instagram", ev("ig_follow")],
              ["Shared a pick on WhatsApp", ev("pick_wa")],
              ["Shared a quiz score", ev("quiz_share")],
              ["Other share buttons", ev("share")],
              ["Turned on notifications", n(x.after_pick.push_on)],
            ]}
          />
        </Sub>
        <Sub title={`Sign-in steps · ${rl}`}>
          <Grid>
            <Stat value={n(x.signin.done_username)} label="signed up with username" sub={`${n(x.signin.new_username_accounts)} new username accounts`} />
            <Stat value={n(x.signin.done_google)} label="signed in with Google" sub={`${pct(n(x.signin.done_google), n(x.signin.google_tap))} of Google taps`} />
          </Grid>
          <Table
            head={["Step", "People"]}
            rows={[
              ["Opened the sign-in bar", n(x.signin.bar_opened)],
              ["Tapped sign in on the points line", n(x.signin.stakes_tap)],
              ["Tapped Google", n(x.signin.google_tap)],
              ["Hit the app-browser block", n(x.signin.inapp_block)],
              ["Opened Chrome or copied the link", n(x.signin.open_chrome)],
              ["Chose username", n(x.signin.username_chosen)],
              ["Started username sign-up", n(x.signin.username_start)],
              ["Username sign-up failed", n(x.signin.username_fail)],
              ["Finished username sign-up", n(x.signin.done_username)],
              ["Logged in with username", n(x.signin.username_login)],
              ["Username log-in failed", n(x.signin.username_login_fail)],
              ["Username accounts with an email (all time)", n(x.signin.with_results_email)],
            ]}
          />
        </Sub>
        <Sub title="Shares by button">
          <Table head={["What", "Where", "Taps"]} rows={d.shares_by.map((s) => [s.kind, s.channel, n(s.n)])} />
        </Sub>
      </Section>

      <Section id="armies" title="Fan armies & leaderboard" note="Points include predictions, quiz and streak bonuses. Guests count at half.">
        {v.armies
          .filter((a) => a.top.some((r) => n(r.fans) > 0))
          .map((a) => (
            <Sub key={a.show} title={a.show}>
              <Table head={["Army", "Points", "Fans"]} rows={a.top.map((r) => [`${r.label}${r.evicted ? " (out)" : ""}`, n(r.points), n(r.fans)])} />
            </Sub>
          ))}
        <Sub title={`Top 10 players overall · ${n(g.guests_on_board)} guests in the top 100`}>
          <Table head={["Player", "Points", "Right"]} rows={g.top_players.map((p) => [`${p.name}${p.guest ? " (guest)" : ""}`, n(p.points), n(p.correct)])} />
        </Sub>
      </Section>

      <Section id="ops" title="To do & operations">
        {v.locked.length > 0 ? (
          <Sub title="Waiting for a result">
            <Table head={["Question", "Locked"]} rows={v.locked.map((l) => [`${l.show}: ${l.title}`, ist(l.lock_at)])} />
          </Sub>
        ) : (
          <p className="text-sm text-white/70">Every locked question is settled.</p>
        )}
        <Sub title="Coming up">
          <Table head={["Show", "Open", "Lock in 48h", "Next lock"]} rows={v.upcoming.map((u) => [u.show, n(u.open_n), n(u.next48), u.next_lock ? ist(u.next_lock) : "none"])} />
          <p className={`text-sm font-semibold ${n(v.quiz_days_left) < 5 ? "text-[#ff6b9d]" : "text-white/70"}`}>Quiz questions scheduled for {n(v.quiz_days_left)} more days.</p>
        </Sub>
        <Sub title="Result emails sent">
          <Table head={["Day", "Emails"]} rows={g.emails_by_day.map((e) => [dayLabel(e.day), n(e.n)])} />
          <p className="text-xs text-white/55">Brevo free plan: 300 a day. Push notifications sent in total: {n(g.pushes)}.</p>
        </Sub>
        <Sub title="Storage">
          <Grid cols={3}>
            <Stat value={g.storage.db} label="database" sub={`${pctNum(n(g.storage.db_bytes), 500 * 1024 * 1024)}% of the 500 MB free limit`} tone={n(g.storage.db_bytes) > 350 * 1024 * 1024 ? "bad" : undefined} />
            <Stat value={n(g.storage.events_rows)} label="raw events kept" sub={g.storage.events_size} />
            <Stat value={g.storage.oldest_event ? dayLabel(new Date(g.storage.oldest_event).toISOString().slice(0, 10)) : "–"} label="oldest raw event" sub="cleaned nightly: 7/30 days" />
          </Grid>
        </Sub>
        <Sub title="Older features">
          <Grid cols={3}>
            <Stat value={n(d.reveals)} label="saw a result popup" />
            <Stat value={n(d.reminders)} label="remind-me taps" />
            <Stat value={n(d.challenge_opens)} label="challenge links opened" />
            <Stat value={n(d.leagues_created)} label="leagues created" />
            <Stat value={n(d.league_joins)} label="league joins" />
            <Stat value={n(d.double_downs)} label="Double Down taps" />
          </Grid>
        </Sub>
      </Section>

      <Section id="raw" title="Raw data" note="Every tracked action and the latest activity." open={false}>
        <Sub title={`Everything tracked · ${rl}`}>
          <Table head={["Action", "Times", "People"]} rows={d.actions.map((a) => [ACTION_NAMES[a.name] ?? a.name, n(a.total), n(a.people)])} />
        </Sub>
        <Sub title="Live feed (last 40, no names)">
          <ul className="space-y-1 text-sm">
            {d.recent.length === 0 && <li className="text-white/55">Nothing yet.</li>}
            {d.recent.map((e, i) => (
              <li key={i} className="flex items-baseline justify-between gap-3 border-t border-white/10 py-1.5">
                <span className="min-w-0 truncate">
                  <span className="font-semibold">{FEED_NAMES[e.name] ?? ACTION_NAMES[e.name] ?? e.name}</span>
                  {e.detail && <span className="text-white/55"> {e.detail}</span>}
                  <span className="text-white/40"> via {e.src}</span>
                  {e.is_guest && <span className="text-white/40"> · guest</span>}
                </span>
                <span className="shrink-0 text-xs tabular-nums text-white/50">{ist(e.at)}</span>
              </li>
            ))}
          </ul>
        </Sub>
      </Section>
    </div>
  );
}
