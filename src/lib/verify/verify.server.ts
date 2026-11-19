// Server-only. WhatsApp "click to verify" for external developer apps.
// The person sends "VERIFY <token>" from their own WhatsApp, which proves they own that number.

export const KERO_WHATSAPP_NUMBER = "250794433166";
const TOKEN_RE = /^\s*VERIFY\s+(KR-[A-Z0-9]{6})\s*$/i;

export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomChars(n: number, alphabet: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
}

export function newToken(): string {
  return `KR-${randomChars(6, "ABCDEFGHJKLMNPQRSTUVWXYZ23456789")}`;
}

export function newApiKey(): string {
  return `kero_live_${randomChars(40, "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789")}`;
}

export function parseVerifyMessage(text: string): string | null {
  const m = text.match(TOKEN_RE);
  return m?.[1] ? m[1].toUpperCase() : null;
}

export function verifyLink(token: string): string {
  return `https://wa.me/${KERO_WHATSAPP_NUMBER}?text=${encodeURIComponent(`VERIFY ${token}`)}`;
}

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: CORS });
}

/** Returns the active developer key row for a "Bearer kero_live_..." header, or null. */
export async function authenticateDeveloper(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const key = header.replace(/^Bearer\s+/i, "").trim();
  if (!key.startsWith("kero_live_") || key.length > 100) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("kero_developer_keys")
    .select("id, is_active")
    .eq("key_hash", await sha256(key))
    .maybeSingle();
  if (!data?.is_active) return null;
  void supabaseAdmin.from("kero_developer_keys").update({ last_used_at: new Date().toISOString() }).eq("id", data.id).then(() => {});
  return data;
}

/** Called by the WhatsApp webhook. Returns the reply to send, or null if the text isn't a verify message. */
export async function confirmVerification(from: string, text: string): Promise<string | null> {
  const token = parseVerifyMessage(text);
  if (!token) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: row } = await supabaseAdmin
    .from("kero_verifications")
    .select("id, app_name, status, phone, expires_at")
    .eq("token", token)
    .maybeSingle();
  if (!row) return "This verification code was not found. Please go back to the app and start again.";
  if (row.status === "verified") {
    return row.phone === from ? `Your number is already verified for ${row.app_name}.` : "This verification code was already used.";
  }
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await supabaseAdmin.from("kero_verifications").update({ status: "expired" }).eq("id", row.id);
    return "This verification code has expired. Please go back to the app and request a new one.";
  }
  const { error } = await supabaseAdmin
    .from("kero_verifications")
    .update({ status: "verified", phone: `+${from}`, verified_at: new Date().toISOString() })
    .eq("id", row.id)
    .eq("status", "pending");
  if (error) throw new Error(`verification update failed: ${error.message}`);
  return `✅ Your WhatsApp number has been verified for ${row.app_name}. You can return to the app now.`;
}
