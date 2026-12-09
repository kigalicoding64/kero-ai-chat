// Incoming WhatsApp callbacks from the Lovable connector gateway.
// Path is a contract: POST /api/public/whatsapp/webhook

import { createFileRoute } from "@tanstack/react-router";
import { redactCompanyPins } from '@/lib/company-access';

interface WaValue {
  contacts?: { profile?: { name?: string }; wa_id?: string }[];
  messages?: {
    id?: string;
    from?: string;
    timestamp?: string;
    type?: string;
    text?: { body?: string };
    audio?: { id?: string; mime_type?: string; voice?: boolean };
    image?: { caption?: string };
    video?: { caption?: string };
    document?: { caption?: string };
    button?: { text?: string };
    interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
    context?: { id?: string };
  }[];
  statuses?: {
    id?: string;
    status?: string;
    timestamp?: string;
    errors?: { title?: string; message?: string }[];
  }[];
}

function waValue(payload: unknown): WaValue {
  const entry = (payload as { entry?: { changes?: { value?: WaValue }[] }[] })?.entry?.[0];
  return entry?.changes?.[0]?.value ?? {};
}

const STATUS_RANK: Record<string, number> = {
  accepted: 0,
  sent: 1,
  delivered: 2,
  read: 3,
  failed: 4,
};

export const Route = createFileRoute("/api/public/whatsapp/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["WHATSAPP_API_KEY"];
        if (!secret) return new Response("not configured", { status: 500 });

        const deliveryId = request.headers.get("x-lovable-delivery")?.trim();
        const event = request.headers.get("x-lovable-event")?.trim();
        if (!deliveryId || !event) return new Response("missing headers", { status: 400 });

        const { verifyWebhookRequest } = await import("@lovable.dev/webhooks-js");
        let payload: unknown;
        try {
          const verified = await verifyWebhookRequest({
            req: request,
            secret,
            maxBodyBytes: 4 * 1024 * 1024,
          });
          payload = verified.payload;
        } catch (error) {
          console.error("[whatsapp] signature verification failed", error);
          return new Response("invalid signature", { status: 401 });
        }

        if (!process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
          console.warn("[whatsapp] privileged server key not set on this host; WhatsApp is handled by the Lovable-hosted app.");
          return new Response("whatsapp not available on this host", { status: 503 });
        }
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        // 1. Durable inbox first, deduplicated on the delivery id.
        const { data: existing, error: readError } = await supabaseAdmin
          .from("whatsapp_webhook_events")
          .select("id, processed_at")
          .eq("delivery_id", deliveryId)
          .maybeSingle();

        if (readError) return new Response("storage error", { status: 500 });

        if (!existing) {
          const { error } = await supabaseAdmin
            .from("whatsapp_webhook_events")
            .insert({ delivery_id: deliveryId, event, payload: redactCompanyPins(payload) as never });
          if (error && !error.message.includes("duplicate")) {
            console.error("[whatsapp] inbox write failed", error.message);
            return new Response("storage error", { status: 500 });
          }
        }

        const processDelivery = async (id: string, type: string, body: unknown) => {
          try {
            let complete = true;
            if (type === "whatsapp.message") await handleInbound(supabaseAdmin, waValue(body));
            else if (type === "whatsapp.status") complete = await handleStatus(supabaseAdmin, waValue(body));
            const result = await supabaseAdmin.from("whatsapp_webhook_events")
              .update({ processed_at: complete ? new Date().toISOString() : null, processing_error: null, next_attempt_at: new Date(Date.now() + 60_000).toISOString() })
              .eq("delivery_id", id);
            if (result.error) throw new Error(result.error.message);
            return true; // Unmatched statuses are durably deferred until an outbound id exists.
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            console.error("[whatsapp] processing failed", message);
            const saved = await supabaseAdmin
              .from("whatsapp_webhook_events")
              .update({ processing_error: message.slice(0, 500), next_attempt_at: new Date(Date.now() + 60_000).toISOString() })
              .eq("delivery_id", id);
            if (saved.error) console.error("[whatsapp] recovery state write failed", saved.error.message);
            return false;
          }
        };

        // Replies take longer than the gateway's 5s window, which cut the work off
        // before Kero could answer. Acknowledge now and finish in the background.
        const task = (async () => {
          const ok = existing?.processed_at ? true : await processDelivery(deliveryId, event, payload);
          // Bounded recovery on new traffic; deferred failures cannot monopolize the batch.
          const pending = await supabaseAdmin.from("whatsapp_webhook_events")
            .select("delivery_id, event, payload").is("processed_at", null)
            .neq("delivery_id", deliveryId).lte("next_attempt_at", new Date().toISOString())
            .order("next_attempt_at", { ascending: true }).limit(3);
          if (pending.error) throw new Error(pending.error.message);
          for (const row of pending.data ?? []) await processDelivery(row.delivery_id, row.event, row.payload);
          return ok;
        })().catch((error) => { console.error("[whatsapp] recovery failed", error); return false; });
        if (await runInBackground(task)) {
          return new Response("ok");
        }
        const ok = await task;
        return ok ? new Response("ok") : new Response("processing error", { status: 500 });
      },
    },
  },
});

type Admin = typeof import("@/integrations/supabase/client.server")["supabaseAdmin"];

async function handleStatus(admin: Admin, value: WaValue) {
  const { reconcileExecutiveStatuses } = await import("@/lib/whatsapp/executive.server");
  const { reconcileCompanyStatuses } = await import('@/lib/whatsapp/company.server');
  let complete = true;
  for (const status of value.statuses ?? []) {
    if (!status.id || !status.status) continue;
    const executive = await reconcileExecutiveStatuses(admin, status.id, value.statuses);
    const company = await reconcileCompanyStatuses(admin, status.id, value.statuses);
    const { data: row, error: readError } = await admin
      .from("whatsapp_messages")
      .select("id, status")
      .eq("wa_message_id", status.id)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    // A callback can arrive before the outbound row is saved; the stored event
    // keeps it durable and the next callback (or the send) reconciles it.
    if (!row) { if (!executive && !company) complete = false; continue; }
    const current = STATUS_RANK[row.status] ?? -1;
    const next = STATUS_RANK[status.status] ?? -1;
    if (next < current) continue;
    const updated = await admin
      .from("whatsapp_messages")
      .update({
        status: status.status,
        error: status.errors?.[0]?.message ?? status.errors?.[0]?.title ?? null,
        provider_timestamp: status.timestamp
          ? new Date(Number(status.timestamp) * 1000).toISOString()
          : null,
      })
      .eq("id", row.id);
    if (updated.error) throw new Error(updated.error.message);
  }
  return complete;
}

/** Short pause so a quick follow-up message is answered together. */
const REPLY_DELAY_MS = 0;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Keeps the worker alive after the response on Cloudflare; false elsewhere (dev). */
async function runInBackground(task: Promise<unknown>): Promise<boolean> {
  try {
    const spec = "cloudflare:workers";
    const mod = (await import(/* @vite-ignore */ spec)) as { waitUntil?: (p: Promise<unknown>) => void };
    if (typeof mod.waitUntil !== "function") return false;
    mod.waitUntil(task);
    return true;
  } catch {
    return false;
  }
}

async function handleInbound(admin: Admin, value: WaValue) {
  const { sendWhatsAppText, sendTypingIndicator, sendMirroredReply } = await import("@/lib/whatsapp/gateway.server");
  const { generateWhatsAppReply } = await import("@/lib/whatsapp/reply.server");
  const contactName = value.contacts?.[0]?.profile?.name ?? null;

  for (const message of value.messages ?? []) {
    const from = message.from;
    const waId = message.id;
    if (!from || !waId) continue;
    // Show "typing…" (and blue ticks) right away while Kero prepares the answer.
    void sendTypingIndicator(waId).catch(() => {});
    let text = (
      message.text?.body ??
      message.button?.text ??
      message.interactive?.button_reply?.title ??
      message.interactive?.list_reply?.title ??
      message.image?.caption ?? message.video?.caption ?? message.document?.caption ?? ""
    ).trim();
    let voiceFailed = false;
    if (message.type === "audio" && message.audio?.id) {
      try {
        const { downloadWhatsAppMedia, transcribeVoiceNote } = await import("@/lib/whatsapp/voice.server");
        const transcript = await transcribeVoiceNote(await downloadWhatsAppMedia(message.audio.id));
        if (transcript) text = `[Voice note] ${transcript}`;
        else voiceFailed = true;
      } catch (error) {
        console.error("[whatsapp] voice note failed", error);
        voiceFailed = true;
      }
    }

    // Developer "click to verify": answer instantly, skip the hotel relay and AI.
    if (text) {
      const { confirmVerification } = await import("@/lib/verify/verify.server");
      const verifyReply = await confirmVerification(from, text);
      if (verifyReply) {
        await sendWhatsAppText(from, verifyReply);
        continue;
      }
    }

    // Company login is sender-bound and separate from global executive privileges.
    // Unregistered guests and members outside a company session keep the existing relay/support path.
    if (text) {
      const { handleCompanyInbound } = await import('@/lib/whatsapp/company.server');
      if (await handleCompanyInbound(admin, from, waId, text)) continue;
    }

    // EGREED staff commands (rooms, tasks, stock, login...) are answered by EGREED, not the AI.
    if (text) {
      // Authorization uses only the sender from the verified Meta payload.
      const { handleExecutiveInbound } = await import("@/lib/whatsapp/executive.server");
      if (await handleExecutiveInbound(admin, from, waId, text, message.context?.id)) continue;
      const { checkStaffRelay } = await import("@/lib/whatsapp/relay.server");
      const relay = await checkStaffRelay(from, text);
      if (relay.handled && relay.reply) {
        await sendWhatsAppText(from, relay.reply);
        continue;
      }
    }

    // Already handled (gateway retry or duplicate)?
    const { data: seen, error: seenError } = await admin
      .from("whatsapp_messages")
      .select("id, conversation_id, created_at")
      .eq("wa_message_id", waId)
      .maybeSingle();
    if (seenError) throw new Error(seenError.message);
    // A previous attempt may have been cut off before replying (gateway retry).
    // Only skip when a reply already exists after this message.
    let resumeRow: { id: string; created_at: string } | null = null;
    if (seen) {
      const { data: answered, error: answeredError } = await admin
        .from("whatsapp_messages")
        .select("id")
        .eq("conversation_id", seen.conversation_id)
        .eq("direction", "outbound")
        .gte("created_at", seen.created_at)
        .neq("status", "failed")
        .limit(1);
      if (answeredError) throw new Error(answeredError.message);
      if ((answered ?? []).length > 0) continue;
      if (Date.now() - new Date(seen.created_at).getTime() > 10 * 60_000) continue;
      resumeRow = { id: seen.id, created_at: seen.created_at };
    }

    const { data: number, error: numberError } = await admin
      .from("whatsapp_numbers")
      .select("id, user_id, verified, auto_reply, verification_code, code_expires_at")
      .eq("phone_e164", from)
      .maybeSingle();
    if (numberError) throw new Error(numberError.message);

    // --- Ownership confirmation: the owner may send the 6-digit code at any time ---
    if (number && !number.verified) {
      const match = text.match(/(\d{6})/);
      const fresh =
        number.code_expires_at !== null && new Date(number.code_expires_at).getTime() > Date.now();
      if (match && fresh && match[1] === number.verification_code) {
        await admin
          .from("whatsapp_numbers")
          .update({
            verified: true,
            verified_at: new Date().toISOString(),
            verification_code: null,
            code_expires_at: null,
          })
          .eq("id", number.id);
        await sendWhatsAppText(
          from,
          "Your number is now confirmed. I'm here any time — day or night.",
        );
        continue;
      }
    }

    // Public guests use the support line's owner, not a new user or registered number.
    // Each sender still gets an isolated thread under the existing RLS policies.
    const { supportConversationNumber, conversationTurns } = await import('@/lib/whatsapp/conversation.server');
    const conversationNumber = number ?? await supportConversationNumber(admin);

    // --- Normal conversation ---
    let { data: thread, error: threadError } = await admin
      .from("whatsapp_conversations")
      .select("id")
      .eq("number_id", conversationNumber.id)
      .eq("contact_phone", from)
      .maybeSingle();
    if (threadError) throw new Error(threadError.message);

    if (!thread) {
      const { data: created, error } = await admin
        .from("whatsapp_conversations")
        .insert({
          user_id: conversationNumber.user_id,
          number_id: conversationNumber.id,
          contact_phone: from,
          contact_name: contactName,
        })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      thread = created;
    }
    if (!thread) throw new Error("Conversation could not be created");

    const inserted = resumeRow ? { data: resumeRow, error: null } : await admin
      .from("whatsapp_messages")
      .insert({
        conversation_id: thread.id,
        user_id: conversationNumber.user_id,
        direction: "inbound",
        wa_message_id: waId,
        content: text || `[${message.type ?? "unsupported"} message]`,
        status: "received",
        provider_timestamp: message.timestamp
          ? new Date(Number(message.timestamp) * 1000).toISOString()
          : null,
      })
      .select("id, created_at")
      .single();
    const inboundRow = inserted.data;
    if (inserted.error) throw new Error(inserted.error.message);
    if (!inboundRow) throw new Error("Inbound message could not be stored");

    const updatedThread = await admin
      .from("whatsapp_conversations")
      .update({ last_message_at: new Date().toISOString(), contact_name: contactName })
      .eq("id", thread.id);
    if (updatedThread.error) throw new Error(updatedThread.error.message);

    if (!conversationNumber.auto_reply) continue;
    if (!text) {
      await sendWhatsAppText(
        from,
        voiceFailed
          ? "Sorry, I couldn't hear that voice note clearly. Could you send it again or type it?"
          : "I can read text and voice notes. Could you tell me in a message what you need?",
      );
      continue;
    }

    // Wait a moment: if they keep typing, the newer message answers for both.
    if (REPLY_DELAY_MS) await sleep(REPLY_DELAY_MS);
    const { data: newer, error: newerError } = await admin
      .from("whatsapp_messages")
      .select("id")
      .eq("conversation_id", thread.id)
      .eq("direction", "inbound")
      .gt("created_at", inboundRow.created_at)
      .limit(1);
    if (newerError) throw new Error(newerError.message);
    if ((newer ?? []).length > 0) continue;

    const { data: history, error: historyError } = await admin
      .from("whatsapp_messages")
      .select("direction, content, status")
      .eq("conversation_id", thread.id)
      .order("created_at", { ascending: false })
      .limit(20);
    if (historyError) throw new Error(historyError.message);

    const turns = conversationTurns(history ?? []);

    let reply: string;
    try {
      reply = await generateWhatsAppReply(turns, from);
    } catch (error) {
      console.error("[whatsapp] reply generation failed", error);
      reply = "Sorry, I couldn't get to that just now. Please send your message again in a moment.";
    }

    const sent = await sendMirroredReply(from, reply, text);
    const savedReply = await admin.from("whatsapp_messages").insert({
      conversation_id: thread.id,
      user_id: conversationNumber.user_id,
      direction: "outbound",
      wa_message_id: sent.ok ? sent.id : null,
      content: reply,
      status: sent.ok ? "accepted" : "failed",
      error: sent.ok ? null : sent.error.slice(0, 500),
    });
    if (savedReply.error) throw new Error(savedReply.error.message);
    if (!sent.ok) throw new Error(sent.error);
    // Apply status events that arrived before the outbound row was committed.
    const callbacks = await admin.from('whatsapp_webhook_events').select('payload')
      .eq('event', 'whatsapp.status').is('processed_at', null).order('received_at', { ascending: false }).limit(100);
    if (callbacks.error) throw new Error(callbacks.error.message);
    for (const callback of callbacks.data ?? []) {
      const statuses = waValue(callback.payload).statuses?.filter(status => status.id === sent.id);
      if (statuses?.length) await handleStatus(admin, { statuses });
    }

    const finalUpdate = await admin
      .from("whatsapp_conversations")
      .update({ last_message_at: new Date().toISOString() })
      .eq("id", thread.id);
    if (finalUpdate.error) throw new Error(finalUpdate.error.message);
  }
}

