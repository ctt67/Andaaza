import { createHmac, timingSafeEqual } from "node:crypto";
import { siteUrl } from "@/lib/env";

// Server-only helpers for result emails.

export const EMAIL_FROM = process.env.EMAIL_FROM ?? "Andaaza <results@andaaza.in>";
export const EMAIL_REPLY_TO = process.env.EMAIL_REPLY_TO ?? "andaaza.help@gmail.com";

export function emailConfigured(): boolean {
  return Boolean(process.env.BREVO_API_KEY || process.env.RESEND_API_KEY);
}

function key(): string {
  return process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY ?? "";
}

// A token that proves an unsubscribe link was made by us for this user.
export function unsubscribeToken(userId: string): string {
  return createHmac("sha256", key()).update(`unsub:${userId}`).digest("hex").slice(0, 32);
}

export function validUnsubscribe(userId: string, token: string): boolean {
  const want = Buffer.from(unsubscribeToken(userId));
  const got = Buffer.from(token);
  return want.length === got.length && timingSafeEqual(want, got);
}

export function unsubscribeUrl(userId: string): string {
  return `${siteUrl()}/unsubscribe?u=${userId}&t=${unsubscribeToken(userId)}`;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export async function sendEmail(msg: {
  to: string;
  subject: string;
  html: string;
  text: string;
  unsubscribe: string;
}): Promise<{ ok: boolean; error?: string }> {
  const headers = {
    "List-Unsubscribe": `<${msg.unsubscribe}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };

  // Brevo (free: 300 emails a day) if its key is set, otherwise Resend (free: 100 a day).
  const brevoKey = process.env.BREVO_API_KEY;
  if (brevoKey) {
    const m = EMAIL_FROM.match(/^(.*)<(.+)>$/);
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": brevoKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: { name: (m?.[1] ?? "Andaaza").trim(), email: (m?.[2] ?? EMAIL_FROM).trim() },
        to: [{ email: msg.to }],
        replyTo: { email: EMAIL_REPLY_TO },
        subject: msg.subject,
        htmlContent: msg.html,
        textContent: msg.text,
        headers,
      }),
    });
    if (res.ok) return { ok: true };
    return { ok: false, error: `${res.status} ${(await res.text()).slice(0, 200)}` };
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { ok: false, error: "No email provider key is set" };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: EMAIL_FROM,
      to: [msg.to],
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
      reply_to: EMAIL_REPLY_TO,
      headers,
    }),
  });
  if (res.ok) return { ok: true };
  return { ok: false, error: `${res.status} ${(await res.text()).slice(0, 200)}` };
}
