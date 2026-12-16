import type { Metadata } from "next";
import Link from "next/link";
import { currentAdmin, supabaseAdmin, supabaseServer } from "@/lib/supabase/server";
import { formatIST, isLocked } from "@/lib/types";
import AdminSignIn from "./SignIn";
import {
  addOption,
  createEvent,
  createSeason,
  deleteEvent,
  reopenEvent,
  resetEvent,
  setSeasonStatus,
  settleEvent,
  updateLock,
  voidEvent,
} from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin", robots: { index: false } };

type SeasonRow = { id: string; name: string; slug: string; status: string; shows: { name: string } | null };
type EventRow = {
  id: string;
  season_id: string;
  title: string;
  kind: string;
  lock_at: string;
  status: "open" | "settled" | "void";
  sort: number;
  options: { id: string; label: string; sort: number }[];
  results: { option_id: string }[];
};

const input = "w-full rounded-xl bg-black/40 px-3 py-2 text-sm ring-1 ring-white/15";
const btn = "rounded-full px-4 py-2 text-sm font-bold";

// Value for <input type="datetime-local"> shown in IST.
function toIstInput(iso: string): string {
  return new Date(new Date(iso).getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 16);
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ auth_error?: string; admin_error?: string }>;
}) {
  const { auth_error: authError, admin_error: adminError } = await searchParams;
  const admin = await currentAdmin();

  if (!admin) {
    const supabase = await supabaseServer();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const signedIn = user && !user.is_anonymous;
    return (
      <div className="space-y-4 rounded-3xl bg-white/5 p-6">
        <h1 className="text-2xl font-black">Admin</h1>
        {authError && (
          <p className="rounded-xl bg-red-500/20 p-3 text-sm text-red-200">
            Sign-in problem: {authError}
          </p>
        )}
        {signedIn ? (
          <p className="text-sm text-white/70">
            Signed in as {user!.email}, which isn&apos;t on the admin list. Add it to ADMIN_EMAILS
            in Vercel and redeploy.
          </p>
        ) : (
          <AdminSignIn />
        )}
      </div>
    );
  }

  const db = supabaseAdmin();
  const [{ data: seasonData, error: seasonError }, { data: eventData, error: eventError }] = await Promise.all([
    db.from("seasons").select("id,name,slug,status,shows(name)").order("created_at", { ascending: false }),
    db
      .from("events")
      .select("id,season_id,title,kind,lock_at,status,sort,options!options_event_id_fkey(id,label,sort),results(option_id)")
      .order("sort")
      .order("created_at"),
  ]);
  const seasons = (seasonData ?? []) as unknown as SeasonRow[];
  const events = (eventData ?? []) as EventRow[];

  const { data: crowdData } = events.length
    ? await db.rpc("get_crowd", { p_event_ids: events.map((e) => e.id) })
    : { data: [] };
  const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
  const [{ data: statData }, { data: eventCountData }] = await Promise.all([
    db.rpc("game_stats"),
    db.rpc("event_counts", { p_since: since }),
  ]);
  const stats = (statData as Record<string, number>[] | null)?.[0] ?? null;
  const eventCounts = (eventCountData ?? []) as { name: string; total: number; people: number }[];

  const counts: Record<string, number> = {};
  for (const r of (crowdData ?? []) as { option_id: string; picks: number }[]) {
    counts[r.option_id] = Number(r.picks);
  }

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-black">Admin</h1>
      <p className="text-xs text-white/60">Signed in as {admin.email}. All times are IST.</p>
      {(seasonError || eventError) && (
        <p className="rounded-xl bg-red-500/20 p-3 text-sm text-red-200">
          Couldn&apos;t load: {seasonError?.message ?? eventError?.message}
        </p>
      )}
      {adminError && (
        <p className="rounded-xl bg-red-500/20 p-3 text-sm text-red-200">Didn&apos;t save: {adminError}</p>
      )}

      <section className="space-y-3 rounded-3xl bg-white/5 p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold">How the test is going</h2>
          <Link prefetch={false} href="/admin/insights" className={`${btn} bg-[#ffb627] text-black`}>
            Full insights
          </Link>
        </div>
        {stats && (
          <div className="grid grid-cols-2 gap-2 text-sm">
            {[
              ["Signed-in players", stats.signed_in_players],
              ["Guest players", stats.guest_players],
              ["Signed-in picks", stats.signed_in_picks],
              ["Guest picks", stats.guest_picks],
              ["Leagues", stats.leagues],
              ["League members", stats.league_members],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-xl bg-black/30 px-3 py-2">
                <p className="text-xl font-black">{Number(value)}</p>
                <p className="text-xs text-white/60">{label}</p>
              </div>
            ))}
          </div>
        )}
        <p className="pt-2 text-xs text-white/60">Actions in the last 7 days (total, people)</p>
        {eventCounts.length === 0 ? (
          <p className="text-sm text-white/60">Nothing tracked yet.</p>
        ) : (
          <ul className="text-sm">
            {eventCounts.map((e) => (
              <li key={e.name} className="flex justify-between border-b border-white/10 py-1.5">
                <span>{e.name}</span>
                <span className="text-white/70">
                  {Number(e.total)} ({Number(e.people)})
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-white/50">
          Visitors, sources, the funnel and shares are on the Full insights page.
        </p>
      </section>

      <section className="space-y-3 rounded-3xl bg-white/5 p-5">
        <h2 className="text-lg font-bold">New season</h2>
        <form action={createSeason} className="grid gap-2">
          <input name="show" placeholder="Show (e.g. Bigg Boss)" className={input} required />
          <input name="network" placeholder="Network (optional)" className={input} />
          <input name="season" placeholder="Season name (e.g. Bigg Boss 20 Finale)" className={input} required />
          <input name="slug" placeholder="Slug (e.g. bb20-finale)" className={input} required />
          <select name="status" className={input} defaultValue="live">
            <option value="live">Live (shown on home page)</option>
            <option value="upcoming">Upcoming</option>
          </select>
          <button className={`${btn} bg-white text-black`}>Create season</button>
        </form>
      </section>

      {seasons.map((s) => {
        const seasonEvents = events.filter((e) => e.season_id === s.id);
        return (
          <section key={s.id} className="space-y-4 rounded-3xl bg-white/5 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold">{s.name}</h2>
                <p className="text-xs text-white/60">
                  {s.shows?.name} · /{s.slug} · {s.status}
                </p>
              </div>
              <form action={setSeasonStatus} className="flex gap-2">
                <input type="hidden" name="season_id" value={s.id} />
                <select name="status" defaultValue={s.status} className={input}>
                  <option value="live">live</option>
                  <option value="upcoming">upcoming</option>
                  <option value="ended">ended</option>
                </select>
                <button className={`${btn} bg-white/15`}>Save</button>
              </form>
            </div>

            <details className="rounded-2xl bg-black/30 p-4">
              <summary className="cursor-pointer font-semibold">Add a pick</summary>
              <form action={createEvent} className="mt-3 grid gap-2">
                <input type="hidden" name="season_id" value={s.id} />
                <input name="title" placeholder="Question (e.g. Will Gullu be evicted this week?)" className={input} required />
                <select name="kind" className={input} defaultValue="eviction">
                  <option value="yesno">Yes / No (Haan / Nahi)</option>
                  <option value="eviction">Eviction</option>
                  <option value="winner">Winner</option>
                  <option value="runner_up">Runner-up</option>
                  <option value="captain">Captain</option>
                  <option value="task">Task winner</option>
                  <option value="other">Other</option>
                </select>
                <label className="text-xs text-white/60">Lock time (IST). Set it before the shoot, not the telecast.</label>
                <input type="datetime-local" name="lock_at" className={input} required />
                <input name="sort" type="number" placeholder="Order (0 first)" className={input} />
                <textarea name="options" rows={6} placeholder={"One option per line\nContestant A\nContestant B\n(leave empty for Yes / No)"} className={input} />
                <button className={`${btn} bg-[var(--accent)] text-black`}>Create pick</button>
              </form>
            </details>

            {seasonEvents.map((e) => {
              const total = e.options.reduce((a, o) => a + (counts[o.id] ?? 0), 0);
              const winners = e.results.map((r) => r.option_id);
              const opts = [...e.options].sort((a, b) => a.sort - b.sort);
              return (
                <div key={e.id} className="space-y-3 rounded-2xl bg-black/30 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold">{e.title}</p>
                      <p className="text-xs text-white/60">
                        {e.kind} · {e.status} · {isLocked(e) ? "locked" : "open"} · locks{" "}
                        {formatIST(e.lock_at)} · {total} signed-in picks
                      </p>
                    </div>
                  </div>

                  <form action={settleEvent} className="space-y-1">
                    <input type="hidden" name="event_id" value={e.id} />
                    {opts.map((o) => (
                      <label key={o.id} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name="winner" value={o.id} defaultChecked={winners.includes(o.id)} />
                        <span className="flex-1">{o.label}</span>
                        <span className="text-white/60">
                          {counts[o.id] ?? 0} ({total ? Math.round(((counts[o.id] ?? 0) / total) * 100) : 0}%)
                        </span>
                      </label>
                    ))}
                    <button className={`${btn} mt-2 bg-[var(--accent-2)] text-black`}>
                      {e.status === "settled" ? "Re-settle with ticked options" : "Settle with ticked options"}
                    </button>
                  </form>

                  <div className="flex flex-wrap gap-2">
                    <form action={updateLock} className="flex gap-2">
                      <input type="hidden" name="event_id" value={e.id} />
                      <input type="datetime-local" name="lock_at" defaultValue={toIstInput(e.lock_at)} className={input} />
                      <button className={`${btn} bg-white/15`}>Update lock</button>
                    </form>
                    <form action={addOption} className="flex gap-2">
                      <input type="hidden" name="event_id" value={e.id} />
                      <input name="label" placeholder="Add option" className={input} />
                      <button className={`${btn} bg-white/15`}>Add</button>
                    </form>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <form action={voidEvent}>
                      <input type="hidden" name="event_id" value={e.id} />
                      <button className={`${btn} bg-white/15`}>Void (no points)</button>
                    </form>
                    <form action={reopenEvent}>
                      <input type="hidden" name="event_id" value={e.id} />
                      <button className={`${btn} bg-white/15`}>Undo result</button>
                    </form>
                    <form action={resetEvent} className="flex gap-2">
                      <input type="hidden" name="event_id" value={e.id} />
                      <input name="confirm" placeholder="Type RESET" className={`${input} w-32`} />
                      <button className={`${btn} bg-orange-500/70`}>Wipe all picks</button>
                    </form>
                    <form action={deleteEvent} className="flex gap-2">
                      <input type="hidden" name="event_id" value={e.id} />
                      <input name="confirm" placeholder="Type DELETE" className={`${input} w-32`} />
                      <button className={`${btn} bg-red-500/70`}>Delete</button>
                    </form>
                  </div>
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
