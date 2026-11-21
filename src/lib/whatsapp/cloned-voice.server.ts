// Server-only. Speaks text in the admin's cloned ElevenLabs voice when it is switched on.
const EL = "https://api.elevenlabs.io/v1";

function elKey(): string {
  const key = process.env["ELEVENLABS_API_KEY"];
  if (!key) throw new Error("ElevenLabs is not connected");
  return key;
}

/** Returns the active cloned voice id, or null when off/unavailable. Never throws. */
export async function activeClonedVoiceId(): Promise<string | null> {
  try {
    if (!process.env["ELEVENLABS_API_KEY"]) return null;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin.from("kero_voice_settings").select("voice_id, enabled").eq("id", 1).maybeSingle();
    return data?.enabled && data.voice_id ? data.voice_id : null;
  } catch {
    return null;
  }
}

/** format: "opus_48000_64" for WhatsApp voice notes, "mp3_44100_128" for browser preview. */
export async function speakWithVoice(text: string, voiceId: string, format: string): Promise<ArrayBuffer> {
  const res = await fetch(`${EL}/text-to-speech/${encodeURIComponent(voiceId)}?output_format=${format}`, {
    method: "POST",
    signal: AbortSignal.timeout(20_000),
    headers: { "xi-api-key": elKey(), "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      model_id: "eleven_multilingual_v2",
      voice_settings: { stability: 0.45, similarity_boost: 0.9, style: 0.35, use_speaker_boost: true, speed: 1.0 },
    }),
  });
  if (!res.ok) throw new Error(`voice failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  return res.arrayBuffer();
}

export async function cloneVoice(name: string, audio: Blob, filename: string): Promise<string> {
  const form = new FormData();
  form.append("name", name);
  form.append("files", audio, filename);
  form.append("remove_background_noise", "true");
  form.append("description", "Egreed Technology - Kero voice (Rwandan accent)");
  const res = await fetch(`${EL}/voices/add`, { method: "POST", headers: { "xi-api-key": elKey() }, body: form, signal: AbortSignal.timeout(60_000) });
  const body = await res.text();
  if (!res.ok) throw new Error(`Cloning failed (${res.status}): ${body.slice(0, 300)}`);
  const id = (JSON.parse(body) as { voice_id?: string }).voice_id;
  if (!id) throw new Error("Cloning returned no voice id");
  return id;
}

export function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
