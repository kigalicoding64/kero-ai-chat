// Server-only. All WhatsApp Business calls go through the Lovable connector gateway;
// the connection credentials never reach the browser.

const GATEWAY_URL = "https://connector-gateway.lovable.dev/whatsapp";

function keys() {
  const lovable = process.env["LOVABLE_API_KEY"];
  const connection = process.env["WHATSAPP_API_KEY"];
  if (!lovable || !connection) {
    throw new Error("WhatsApp is not connected (missing gateway credentials).");
  }
  return { lovable, connection };
}

export function whatsappConfigured(): boolean {
  return Boolean(process.env["LOVABLE_API_KEY"] && process.env["WHATSAPP_API_KEY"]);
}

/** Digits-only E.164 (no leading +), as the WhatsApp API expects. */
export function normalizePhone(input: string): string {
  return input.replace(/[^\d]/g, "");
}

async function gatewayFetch(path: string, init: RequestInit = {}) {
  const { lovable, connection } = keys();
  return fetch(`${GATEWAY_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${lovable}`,
      "X-Connection-Api-Key": connection,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

/** Sends a free-form text message. Only valid inside the 24h customer service window. */
export async function sendWhatsAppText(
  to: string,
  body: string,
): Promise<{ ok: true; id: string | null } | { ok: false; error: string }> {
  const res = await gatewayFetch("/messages", {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: normalizePhone(to),
      type: "text",
      text: { body: body.slice(0, 4000) },
    }),
  });
  const text = await res.text();
  if (!res.ok) return { ok: false, error: `${res.status}: ${text.slice(0, 400)}` };
  try {
    const json = JSON.parse(text) as { messages?: { id?: string }[] };
    return { ok: true, id: json.messages?.[0]?.id ?? null };
  } catch {
    return { ok: true, id: null };
  }
}

/** Marks the message read and shows "typing…" until the reply is sent (max ~25s). */
export async function sendTypingIndicator(messageId: string): Promise<void> {
  try {
    const res = await gatewayFetch("/messages", {
      method: "POST",
      signal: AbortSignal.timeout(4_000),
      body: JSON.stringify({
        messaging_product: "whatsapp",
        status: "read",
        message_id: messageId,
        typing_indicator: { type: "text" },
      }),
    });
    if (!res.ok) console.warn("[whatsapp] typing indicator failed", res.status, (await res.text()).slice(0, 200));
    else await res.body?.cancel().catch(() => {});
  } catch (error) {
    console.warn("[whatsapp] typing indicator failed", error);
  }
}

/** The business number people should message, as displayed by Meta. */
export async function getBusinessNumber(): Promise<string | null> {
  try {
    const res = await gatewayFetch("/phone_number?fields=display_phone_number", { method: "GET" });
    if (!res.ok) return null;
    const json = (await res.json()) as { display_phone_number?: string };
    return json.display_phone_number ?? null;
  } catch {
    return null;
  }
}

/** Hosts an Ogg/Opus clip in public storage and sends it as a WhatsApp voice note by link. */
export async function sendWhatsAppVoice(to: string, audio: ArrayBuffer): Promise<{ ok: boolean; id?: string | null; error?: string }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const bucket = "whatsapp-voice";
  await supabaseAdmin.storage.createBucket(bucket, { public: true }).catch(() => {});
  const path = `${Date.now()}-${crypto.randomUUID()}.ogg`;
  const up = await supabaseAdmin.storage.from(bucket).upload(path, audio, { contentType: "audio/ogg" });
  if (up.error) return { ok: false, error: `upload: ${up.error.message}` };
  const link = supabaseAdmin.storage.from(bucket).getPublicUrl(path).data.publicUrl;
  const res = await gatewayFetch("/messages", {
    method: "POST",
    body: JSON.stringify({ messaging_product: "whatsapp", to: normalizePhone(to), type: "audio", audio: { link } }),
  });
  const raw = await res.text();
  if (!res.ok) return { ok: false, error: `${res.status}: ${raw.slice(0, 300)}` };
  try {
    return { ok: true, id: (JSON.parse(raw) as { messages?: { id?: string }[] }).messages?.[0]?.id ?? null };
  } catch {
    return { ok: true, id: null };
  }
}

/** True when the person asked for a written answer (e.g. "write it", "andika", "en texte"). */
export function wantsText(text: string): boolean {
  return /\b(text|txt|write|written|type it|in writing|andika|nyandikira|mu nyandiko|texte|écri|ecri|maandishi|andikia)\b/i.test(text);
}

/**
 * Mirrors the channel: a voice note gets a voice note only, typed text gets text only.
 * Falls back to text if the voice reply can't be made, so the person always gets an answer.
 */
export async function sendMirroredReply(
  to: string,
  reply: string,
  inbound: string,
): Promise<{ ok: true; id: string | null } | { ok: false; error: string }> {
  if (inbound.startsWith("[Voice note]") && !wantsText(inbound)) {
    try {
      const { synthesizeVoiceNote } = await import("@/lib/whatsapp/voice.server");
      const r = await sendWhatsAppVoice(to, await synthesizeVoiceNote(reply));
      if (r.ok) return { ok: true, id: r.id ?? null };
      console.warn("[whatsapp] voice reply failed, sending text", r.error);
    } catch (error) {
      console.warn("[whatsapp] voice reply failed, sending text", error);
    }
  }
  return sendWhatsAppText(to, reply);
}

/** After a text reply to a voice note, also send it spoken. Never throws. */
export async function sendSpokenReply(to: string, reply: string): Promise<void> {
  try {
    const { synthesizeVoiceNote } = await import("@/lib/whatsapp/voice.server");
    const r = await sendWhatsAppVoice(to, await synthesizeVoiceNote(reply));
    if (!r.ok) console.warn("[whatsapp] voice reply failed", r.error);
  } catch (error) {
    console.warn("[whatsapp] voice reply failed", error);
  }
}
