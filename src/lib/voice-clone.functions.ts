import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function assertAdmin(context: { supabase: any; userId: string }) {
  const { data, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (error || !data) throw new Error("Only administrators can manage Kero's voice.");
}

export const getVoiceSettings = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await assertAdmin(context);
  const { data } = await context.supabase.from("kero_voice_settings").select("voice_id, voice_name, enabled, updated_at").eq("id", 1).maybeSingle();
  return { connected: Boolean(process.env["ELEVENLABS_API_KEY"]), voiceName: data?.voice_name ?? null, hasVoice: Boolean(data?.voice_id), enabled: Boolean(data?.enabled) };
});

export const cloneMyVoice = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    name: z.string().trim().min(1).max(60),
    audioBase64: z.string().min(100).max(15_000_000),
    mime: z.string().max(80),
    filename: z.string().max(120),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { cloneVoice } = await import("@/lib/whatsapp/cloned-voice.server");
    const bin = Uint8Array.from(atob(data.audioBase64), (c) => c.charCodeAt(0));
    const voiceId = await cloneVoice(data.name, new Blob([bin], { type: data.mime || "audio/webm" }), data.filename || "sample.webm");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("kero_voice_settings").upsert({ id: 1, voice_id: voiceId, voice_name: data.name, enabled: true, updated_at: new Date().toISOString() });
    if (error) throw new Error("Voice was cloned but could not be saved.");
    await supabaseAdmin.from("audit_logs").insert({ user_id: context.userId, action: "voice_cloned", details: { name: data.name } });
    return { ok: true };
  });

export const setVoiceEnabled = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ enabled: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("kero_voice_settings").update({ enabled: data.enabled, updated_at: new Date().toISOString() }).eq("id", 1);
    if (error) throw new Error("Could not update the voice setting.");
    return { ok: true };
  });

export const previewMyVoice = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ text: z.string().trim().min(1).max(400) }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { data: row } = await context.supabase.from("kero_voice_settings").select("voice_id").eq("id", 1).maybeSingle();
    if (!row?.voice_id) throw new Error("Clone your voice first.");
    const { speakWithVoice, toBase64 } = await import("@/lib/whatsapp/cloned-voice.server");
    return { audio: toBase64(await speakWithVoice(data.text, row.voice_id, "mp3_44100_128")) };
  });
