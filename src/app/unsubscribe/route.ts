import { validUnsubscribe } from "@/lib/email";
import { siteUrl } from "@/lib/env";
import { supabaseAdmin } from "@/lib/supabase/server";

// Stops result emails for one player. Works from the email link (GET) and from mail apps'
// one-click unsubscribe button (POST).
export const dynamic = "force-dynamic";

async function optOut(req: Request): Promise<boolean> {
  const url = new URL(req.url);
  const u = url.searchParams.get("u") ?? "";
  const t = url.searchParams.get("t") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(u) || !validUnsubscribe(u, t)) return false;
  const { error } = await supabaseAdmin().from("profiles").update({ email_opt_out: true }).eq("id", u);
  return !error;
}

function page(ok: boolean): Response {
  const body = ok
    ? "Done. You won't get result emails from Andaaza any more. Your picks and points stay as they are."
    : "That link didn't work. Write to us and we'll stop the emails by hand.";
  return new Response(
    `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Andaaza emails</title></head>
<body style="margin:0;background:#241552;color:#f6f1ff;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:30rem;margin:0 auto;padding:48px 20px"><p style="font-size:28px;font-weight:800">Andaaza<span style="color:#f5a623">.</span></p>
<p style="font-size:18px;line-height:1.5">${body}</p><p><a href="${siteUrl()}" style="color:#f5a623">Back to Andaaza</a></p></div></body></html>`,
    { status: ok ? 200 : 400, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

export async function GET(req: Request) {
  return page(await optOut(req));
}

export async function POST(req: Request) {
  const ok = await optOut(req);
  return new Response(ok ? "ok" : "invalid", { status: ok ? 200 : 400 });
}
