import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentAdmin, supabaseAdmin } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Insights", robots: { index: false } };

const LAUNCH = "2026-12-10T16:45:00+05:30";
const TARGET = 500;
const KILL = 50;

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

const RANGES: Record<string, { label: string; since: () => Date }> = {
  launch: { label: "Since launch", since: () => new Date(LAUNCH) },
  today: {
    label: "Today",
    since: () => {
      const ist = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
      return new Date(`${ist}T00:00:00+05:30`);
    },
  },
  "24h": { label: "Last 24h", since: () => new Date(Date.now() - 24 * 3600 * 1000) },
  "7d": { label: "Last 7 days", since: () => new Date(Date.now() - 7 * 24 * 3600 * 1000) },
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
};

const n = (v: number | null | undefined) => Number(v ?? 0);
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((100 * a) / b)}%` : "0%");

function ist(iso: string) {
  return new Date(iso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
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

function Stat({ value, label, sub }: { value: number | string; label: string; sub?: string }) {
  return (
    <div className="rounded-2xl bg-black/30 px-3.5 py-3">
      <p className="text-2xl font-black tabular-nums">{value}</p>
      <p className="text-xs font-semibold text-white/70">{label}</p>
      {sub && <p className="pt-0.5 text-[11px] text-white/45">{sub}</p>}
    </div>
  );
}

function Bars({ rows, label }: { rows: { key: string; a: number; b: number }[]; label: (k: string) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.a));
  if (!rows.length) return <p className="text-sm text-white/55">No data yet.</p>;
  return (
    <div className="space-y-1.5">
      {rows.map((r) => (
        <div key={r.key} className="grid grid-cols-[4.5rem_1fr_3.5rem] items-center gap-2 text-xs">
          <span className="text-white/60 tabular-nums">{label(r.key)}</span>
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
          <span className="h-2 w-2 rounded-full bg-white/25" /> visitors
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#e5007d]" /> picked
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
  const range = rangeParam && RANGES[rangeParam] ? rangeParam : "launch";
  const since = RANGES[range].since();

  const { data, error } = await supabaseAdmin().rpc("insights", { p_since: since.toISOString() });
  const d = data as Insights | null;

  if (error || !d) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-black">Insights</h1>
        <p className="rounded-xl bg-red-500/20 p-3 text-sm text-red-200">
          Couldn&apos;t load: {error?.message ?? "no data"}.{" "}
          {error?.message?.includes("insights") && "Run supabase/migrations/0006_insights.sql in the SQL Editor first."}
        </p>
        <Link href="/admin" className="text-sm font-bold underline">
          Back to admin
        </Link>
      </div>
    );
  }

  const pickers = n(d.pickers);
  const funnel = [
    { label: "Visited", v: n(d.visitors) },
    { label: "Made a pick", v: n(d.pickers_tracked) },
    { label: "Tapped sign in", v: n(d.signin_clicks) },
    { label: "Signed in", v: n(d.signins) },
    { label: "Shared", v: n(d.sharers) },
  ];
  const top = Math.max(1, funnel[0].v);
  const perSharer = n(d.sharers) ? (n(d.share_visits) / n(d.sharers)).toFixed(1) : "0";
  const verdict =
    pickers >= TARGET
      ? "Past 500. Build the full season version."
      : pickers < KILL
        ? `Under ${KILL} so far. Below the kill line if it stays here by the finale.`
        : "Between the kill line and the target. Keep pushing.";

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-black">Insights</h1>
          <Link href="/admin" className="text-sm font-bold text-white/70 hover:text-white">
            Back to admin
          </Link>
        </div>
        <p className="text-xs text-white/55">
          From {ist(since.toISOString())} IST. Updated when you reload. Visitors are counted per browser.
        </p>
        <nav className="flex flex-wrap gap-2 pt-1">
          {Object.entries(RANGES).map(([key, r]) => (
            <Link
              key={key}
              href={`/admin/insights?range=${key}`}
              className={`rounded-full px-3.5 py-1.5 text-sm font-bold ${
                key === range ? "bg-white text-black" : "bg-white/10 hover:bg-white/15"
              }`}
            >
              {r.label}
            </Link>
          ))}
        </nav>
      </div>

      <Card title="The test" note={`Scale at ${TARGET} people with a pick, kill under ${KILL}. Counted from real picks.`}>
        <div className="space-y-2">
          <div className="flex items-end justify-between">
            <p className="text-4xl font-black tabular-nums">
              {pickers}
              <span className="text-lg text-white/50"> / {TARGET}</span>
            </p>
            <p className="text-xs text-white/60">{n(d.pickers_signed_in)} signed in</p>
          </div>
          <div className="relative h-3 overflow-hidden rounded-full bg-black/40">
            <span
              className="absolute inset-y-0 left-0 rounded-full bg-[#ffb627]"
              style={{ width: `${Math.min(100, (100 * pickers) / TARGET)}%` }}
            />
            <span className="absolute inset-y-0 w-0.5 bg-red-400" style={{ left: `${(100 * KILL) / TARGET}%` }} />
          </div>
          <p className="text-sm text-white/75">{verdict}</p>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-2">
        <Stat value={n(d.visitors)} label="Visitors" sub={`${n(d.new_visitors)} new, ${n(d.mobile_share)}% on phones`} />
        <Stat value={n(d.picks)} label="Picks made" sub={`by ${pickers} people`} />
        <Stat value={n(d.new_accounts)} label="New Google accounts" sub={`${pct(n(d.signins), n(d.signin_clicks))} of sign-in taps finish`} />
        <Stat value={n(d.returning)} label="Came back another day" sub={pct(n(d.returning), n(d.visitors)) + " of visitors"} />
        <Stat value={n(d.shares)} label="Share taps" sub={`by ${n(d.sharers)} people`} />
        <Stat value={n(d.share_visits)} label="Visits from shared links" sub={`${perSharer} per sharer`} />
      </div>

      <Card title="Funnel" note="Same visitor counted at each step. Percent is of everyone who visited.">
        <div className="space-y-2">
          {funnel.map((f) => (
            <div key={f.label} className="space-y-1">
              <div className="flex justify-between text-sm">
                <span className="font-semibold">{f.label}</span>
                <span className="tabular-nums text-white/75">
                  {f.v} <span className="text-white/45">({pct(f.v, top)})</span>
                </span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-black/40">
                <div className="h-full rounded-full bg-[#e5007d]" style={{ width: `${(100 * f.v) / top}%` }} />
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card
        title="Where people came from"
        note="First visit decides the source. share_wa, share_copy and share_native are our own share links. Add ?s=reddit (or ?s=insta) to links you post so they show by name; the Reddit and Instagram apps often hide where a click came from, and those land in direct."
      >
        <Table
          head={["Source", "Visitors", "Picked", "Signed in", "Shared"]}
          rows={d.sources.map((s) => [s.src, n(s.visitors), n(s.pickers), n(s.signins), n(s.sharers)])}
        />
      </Card>

      <Card title="Last 24 hours" note="Each row is an hour (IST). Visitors / people who picked.">
        <Bars
          rows={d.hourly.map((h) => ({ key: h.hour, a: n(h.visitors), b: n(h.pickers) }))}
          label={(k) => {
            const hr = Number(k.slice(11, 13));
            return `${k.slice(8, 10)}, ${hr % 12 || 12}${hr < 12 ? "am" : "pm"}`;
          }}
        />
      </Card>

      <Card title="By day">
        <Bars
          rows={d.daily.map((r) => ({ key: r.day, a: n(r.visitors), b: n(r.pickers) }))}
          label={(k) => new Date(`${k}T12:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
        />
      </Card>

      <Card title="Picks per question" note="All picks so far on live seasons, whatever range you picked above.">
        <Table
          head={["Question", "Signed in", "Guests", "x2"]}
          rows={d.questions.map((q) => [q.title, n(q.signed_in), n(q.guests), n(q.doubled)])}
        />
      </Card>

      <Card title="Shares" note="Which button, on what.">
        <Table head={["What", "Where", "Taps"]} rows={d.shares_by.map((s) => [s.kind, s.channel, n(s.n)])} />
      </Card>

      <Card title="Other actions">
        <div className="grid grid-cols-2 gap-2">
          <Stat value={n(d.double_downs)} label="Double Downs turned on" />
          <Stat value={n(d.reminders)} label="Remind me taps" />
          <Stat value={n(d.reveals)} label="Saw a result popup" />
          <Stat value={n(d.challenge_opens)} label="Challenge links opened" />
          <Stat value={n(d.leagues_created)} label="Leagues created" />
          <Stat value={n(d.league_joins)} label="League joins" />
        </div>
      </Card>

      <Card title="Top pages">
        <Table head={["Page", "Views", "People"]} rows={d.pages.map((p) => [p.path, n(p.views), n(p.people)])} />
      </Card>

      <Card title="Everything tracked">
        <Table
          head={["Action", "Times", "People"]}
          rows={d.actions.map((a) => [ACTION_NAMES[a.name] ?? a.name, n(a.total), n(a.people)])}
        />
      </Card>

      <Card title="Live feed" note="Last 40 actions, newest first. No names or emails.">
        <ul className="space-y-1 text-sm">
          {d.recent.length === 0 && <li className="text-white/55">Nothing yet.</li>}
          {d.recent.map((e, i) => {
            return (
              <li key={i} className="flex items-baseline justify-between gap-3 border-t border-white/10 py-1.5">
                <span className="min-w-0 truncate">
                  <span className="font-semibold">{FEED_NAMES[e.name] ?? e.name}</span>
                  {e.detail && <span className="text-white/55"> {e.detail}</span>}
                  <span className="text-white/40"> via {e.src}</span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-white/50">{ist(e.at)}</span>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
