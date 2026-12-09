"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { currentAdmin, supabaseAdmin } from "@/lib/supabase/server";

async function db() {
  const admin = await currentAdmin();
  if (!admin) throw new Error("Not an admin");
  return supabaseAdmin();
}

function str(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}

// "2026-12-20T21:00" typed in IST becomes a proper timestamp.
function istToIso(local: string): string {
  if (!local) throw new Error("Lock time is required");
  return new Date(`${local}:00+05:30`).toISOString();
}

function refresh() {
  revalidatePath("/admin");
  revalidatePath("/");
  revalidatePath("/leaderboard");
}

function check(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

async function _createSeason(form: FormData) {
  const supabase = await db();
  const showName = str(form, "show");
  const seasonName = str(form, "season");
  const slug = str(form, "slug").toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  if (!showName || !seasonName || !slug) throw new Error("Show, season and slug are required");

  let { data: show } = await supabase.from("shows").select("id").eq("name", showName).maybeSingle();
  if (!show) {
    const { data, error } = await supabase
      .from("shows")
      .insert({ name: showName, network: str(form, "network") || null })
      .select("id")
      .single();
    check(error);
    show = data;
  }

  const { error } = await supabase
    .from("seasons")
    .insert({ show_id: show!.id, name: seasonName, slug, status: str(form, "status") || "live" });
  check(error);
  refresh();
}

async function _setSeasonStatus(form: FormData) {
  const supabase = await db();
  const { error } = await supabase
    .from("seasons")
    .update({ status: str(form, "status") })
    .eq("id", str(form, "season_id"));
  check(error);
  refresh();
}

async function _createEvent(form: FormData) {
  const supabase = await db();
  const kind = str(form, "kind") || "eviction";
  let options = str(form, "options")
    .split("\n")
    .map((o) => o.trim())
    .filter(Boolean);
  if (kind === "yesno" && options.length === 0) options = ["Haan", "Nahi"];
  if (options.length < 2) throw new Error("Add at least two options, one per line");

  const { data: event, error } = await supabase
    .from("events")
    .insert({
      season_id: str(form, "season_id"),
      title: str(form, "title"),
      kind,
      sort: Number(str(form, "sort") || 0),
      lock_at: istToIso(str(form, "lock_at")),
    })
    .select("id")
    .single();
  check(error);

  const { error: optError } = await supabase
    .from("options")
    .insert(options.map((label, i) => ({ event_id: event!.id, label, sort: i })));
  check(optError);
  refresh();
}

async function _updateLock(form: FormData) {
  const supabase = await db();
  const { error } = await supabase
    .from("events")
    .update({ lock_at: istToIso(str(form, "lock_at")) })
    .eq("id", str(form, "event_id"));
  check(error);
  refresh();
}

async function _addOption(form: FormData) {
  const supabase = await db();
  const label = str(form, "label");
  if (!label) return;
  const { error } = await supabase
    .from("options")
    .insert({ event_id: str(form, "event_id"), label, sort: 999 });
  check(error);
  refresh();
}

async function _settleEvent(form: FormData) {
  const supabase = await db();
  const winners = form.getAll("winner").map(String);
  if (!winners.length) throw new Error("Tick at least one winning option");
  const { error } = await supabase.rpc("settle_event", {
    p_event: str(form, "event_id"),
    p_options: winners,
  });
  check(error);
  refresh();
}

async function _voidEvent(form: FormData) {
  const supabase = await db();
  const { error } = await supabase.rpc("void_event", { p_event: str(form, "event_id") });
  check(error);
  refresh();
}

async function _reopenEvent(form: FormData) {
  const supabase = await db();
  const { error } = await supabase.rpc("reopen_event", { p_event: str(form, "event_id") });
  check(error);
  refresh();
}

async function _resetEvent(form: FormData) {
  const supabase = await db();
  if (str(form, "confirm") !== "RESET") throw new Error("Type RESET to confirm wiping all picks");
  const { error } = await supabase.rpc("reset_event", { p_event: str(form, "event_id") });
  check(error);
  refresh();
}

async function _deleteEvent(form: FormData) {
  const supabase = await db();
  if (str(form, "confirm") !== "DELETE") throw new Error('Type DELETE to confirm');
  const { error } = await supabase.from("events").delete().eq("id", str(form, "event_id"));
  check(error);
  refresh();
}

// Show errors on the admin page instead of crashing it.
async function run(fn: (form: FormData) => Promise<void>, form: FormData) {
  let message: string | null = null;
  try {
    await fn(form);
  } catch (e) {
    message = e instanceof Error ? e.message : String(e);
    console.error("Admin action failed:", message);
  }
  redirect(message ? `/admin?admin_error=${encodeURIComponent(message.slice(0, 300))}` : "/admin");
}

export async function createSeason(form: FormData) {
  await run(_createSeason, form);
}

export async function setSeasonStatus(form: FormData) {
  await run(_setSeasonStatus, form);
}

export async function createEvent(form: FormData) {
  await run(_createEvent, form);
}

export async function updateLock(form: FormData) {
  await run(_updateLock, form);
}

export async function addOption(form: FormData) {
  await run(_addOption, form);
}

export async function settleEvent(form: FormData) {
  await run(_settleEvent, form);
}

export async function voidEvent(form: FormData) {
  await run(_voidEvent, form);
}

export async function reopenEvent(form: FormData) {
  await run(_reopenEvent, form);
}

export async function deleteEvent(form: FormData) {
  await run(_deleteEvent, form);
}

export async function resetEvent(form: FormData) {
  await run(_resetEvent, form);
}
