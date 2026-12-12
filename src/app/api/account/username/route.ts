import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { emailProblem, loginEmail, passwordProblem, usernameProblem } from "@/lib/username";

// Turns the visitor's guest account into a username account, keeping every pick they made.
// The browser then signs in with the username and password to get a permanent session.
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  let body: { username?: string; password?: string; email?: string; adult?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  const username = (body.username ?? "").trim();
  const password = body.password ?? "";
  const contact = (body.email ?? "").trim().toLowerCase();

  const problem = usernameProblem(username) ?? passwordProblem(password) ?? emailProblem(contact);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  if (!body.adult) return NextResponse.json({ error: "Tick the box to confirm you're 18 or older." }, { status: 400 });
  if (!token) return NextResponse.json({ error: "Make a pick first, then save it." }, { status: 401 });

  const db = supabaseAdmin();
  const { data: auth, error: authError } = await db.auth.getUser(token);
  const user = auth?.user;
  if (authError || !user) return NextResponse.json({ error: "Your session expired. Refresh and try again." }, { status: 401 });
  if (!user.is_anonymous) return NextResponse.json({ error: "You're already signed in." }, { status: 400 });

  const { data: taken, error: takenError } = await db.rpc("username_taken", { p_username: username });
  if (takenError) console.error("username_taken:", takenError.message);
  if (taken) return NextResponse.json({ error: "That username is taken." }, { status: 409 });

  const { error: updateError } = await db.auth.admin.updateUserById(user.id, {
    email: loginEmail(username),
    password,
    email_confirm: true,
    user_metadata: { username },
  });
  if (updateError) {
    // Two people grabbing the same name at the same moment: the login address is unique, so the second one lands here.
    const code = (updateError as { code?: string }).code ?? "";
    const msg = /email_exists|already|exists|registered|duplicate|unique/i.test(`${code} ${updateError.message}`)
      ? "That username is taken."
      : "Couldn't save that. Try again.";
    console.error("username signup:", updateError.message);
    return NextResponse.json({ error: msg }, { status: /taken/.test(msg) ? 409 : 500 });
  }

  const { error: promoteError } = await db.rpc("promote_user", { p_user: user.id });
  if (promoteError) console.error("promote_user:", promoteError.message);

  const { error: profileError } = await db.from("profiles").upsert(
    { id: user.id, display_name: username, username, adult_confirmed: true, contact_email: contact || null },
    { onConflict: "id" },
  );
  if (profileError) console.error("profile upsert:", profileError.message);

  return NextResponse.json({ ok: true });
}
