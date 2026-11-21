import { useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Mic, Square, Upload, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cloneMyVoice, getVoiceSettings, previewMyVoice, setVoiceEnabled } from "@/lib/voice-clone.functions";

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export function VoiceStudio() {
  const get = useServerFn(getVoiceSettings);
  const settings = useQuery({ queryKey: ["voice-settings"], queryFn: () => get() });
  const clone = useMutation({ mutationFn: useServerFn(cloneMyVoice), onSuccess: () => { setSample(null); settings.refetch(); } });
  const toggle = useMutation({ mutationFn: useServerFn(setVoiceEnabled), onSuccess: () => settings.refetch() });
  const preview = useMutation({ mutationFn: useServerFn(previewMyVoice), onSuccess: (r: { audio: string }) => { void new Audio(`data:audio/mpeg;base64,${r.audio}`).play(); } });

  const [name, setName] = useState("Kero – Egreed voice");
  const [sample, setSample] = useState<{ blob: Blob; filename: string } | null>(null);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [testText, setTestText] = useState("Muraho! Murakaza neza kuri Egreed Technology. Nakwifasha iki uyu munsi?");
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | null>(null);

  async function startRec() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const chunks: Blob[] = [];
    const mr = new MediaRecorder(stream);
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const type = mr.mimeType || "audio/webm";
      setSample({ blob: new Blob(chunks, { type }), filename: type.includes("mp4") ? "sample.m4a" : "sample.webm" });
    };
    mr.start();
    rec.current = mr;
    setSeconds(0);
    setRecording(true);
    timer.current = window.setInterval(() => setSeconds((s) => s + 1), 1000);
  }
  function stopRec() {
    rec.current?.stop();
    if (timer.current) window.clearInterval(timer.current);
    setRecording(false);
  }
  async function submit() {
    if (!sample) return;
    clone.mutate({ data: { name, audioBase64: await blobToBase64(sample.blob), mime: sample.blob.type, filename: sample.filename } });
  }

  const s = settings.data;
  return (
    <section className="mt-8 rounded-xl border border-border bg-card p-5">
      <h2 className="font-display text-lg font-semibold">Voice studio</h2>
      <p className="mt-1 text-sm text-muted-foreground">Clone your own voice and Rwandan accent. When it's on, Kero speaks every WhatsApp voice reply in your voice.</p>
      {settings.isError && <p className="mt-3 text-sm text-destructive">{settings.error.message}</p>}
      {s && !s.connected && <p className="mt-3 text-sm text-destructive">ElevenLabs is not connected on this host.</p>}

      {s?.hasVoice && (
        <div className="mt-4 flex items-center justify-between rounded-lg border border-border p-3">
          <div>
            <p className="font-medium">{s.voiceName}</p>
            <p className="text-xs text-muted-foreground">{s.enabled ? "Kero is using this voice" : "Off — Kero uses its default voice"}</p>
          </div>
          <Switch checked={s.enabled} disabled={toggle.isPending} onCheckedChange={(v) => toggle.mutate({ data: { enabled: v } })} aria-label="Use my cloned voice" />
        </div>
      )}

      <div className="mt-4 space-y-3">
        <p className="text-sm font-medium">{s?.hasVoice ? "Replace voice" : "Create your voice"}</p>
        <p className="text-xs text-muted-foreground">Speak naturally for 1–2 minutes in a quiet room (Kinyarwanda and English mixed works best), or upload a recording.</p>
        <Input value={name} onChange={(e) => setName(e.target.value)} aria-label="Voice name" />
        <div className="flex flex-wrap gap-2">
          {recording
            ? <Button type="button" variant="destructive" onClick={stopRec}><Square className="mr-1 h-4 w-4" />Stop ({seconds}s)</Button>
            : <Button type="button" variant="secondary" onClick={() => void startRec()}><Mic className="mr-1 h-4 w-4" />Record</Button>}
          <label className="inline-flex cursor-pointer items-center rounded-md border border-border px-3 text-sm">
            <Upload className="mr-1 h-4 w-4" />Upload audio
            <input type="file" accept="audio/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setSample({ blob: f, filename: f.name }); }} />
          </label>
          <Button type="button" disabled={!sample || clone.isPending || recording} onClick={() => void submit()}>{clone.isPending ? "Cloning…" : "Clone & turn on"}</Button>
        </div>
        {sample && <audio controls src={URL.createObjectURL(sample.blob)} className="w-full" />}
        {clone.isError && <p className="text-sm text-destructive">{clone.error.message}</p>}
        {clone.isSuccess && <p className="text-sm text-primary">Your voice is ready and turned on.</p>}
      </div>

      {s?.hasVoice && (
        <div className="mt-5 space-y-2">
          <p className="text-sm font-medium">Test your voice</p>
          <Input value={testText} onChange={(e) => setTestText(e.target.value)} aria-label="Test sentence" />
          <Button type="button" variant="secondary" disabled={preview.isPending} onClick={() => preview.mutate({ data: { text: testText } })}><Play className="mr-1 h-4 w-4" />{preview.isPending ? "Generating…" : "Play"}</Button>
          {preview.isError && <p className="text-sm text-destructive">{preview.error.message}</p>}
        </div>
      )}
    </section>
  );
}
