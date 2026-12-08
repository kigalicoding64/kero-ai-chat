import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { voiceAllowed, voiceLanguage } from "../src/lib/whatsapp/voice-policy";
import { sendMirroredReply } from "../src/lib/whatsapp/gateway.server";

const mocks = vi.hoisted(() => ({ synthesize: vi.fn(), upload: vi.fn() }));
vi.mock("../src/lib/whatsapp/voice.server", () => ({ synthesizeVoiceNote: mocks.synthesize }));
vi.mock("../src/integrations/supabase/client.server", () => ({
  supabaseAdmin: { storage: {
    createBucket: async () => ({}),
    from: () => ({ upload: mocks.upload, getPublicUrl: () => ({ data: { publicUrl: "https://example.org/test.ogg" } }) }),
  } },
}));

beforeEach(() => {
  vi.stubEnv("LOVABLE_API_KEY", "test-only");
  vi.stubEnv("WHATSAPP_API_KEY", "test-only");
  mocks.synthesize.mockReset().mockResolvedValue(new ArrayBuffer(4));
  mocks.upload.mockReset().mockResolvedValue({ error: null });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("WhatsApp voice language restrictions", () => {
  it.each(["Muraho", "amakuru", "Yego", "Nshaka gukora website but ibe fast", "Habari, nataka kujua bei ya huduma.", "你好", "1234"])("rejects unsupported or uncertain speech: %s", (text) => {
    expect(voiceLanguage(text)).toBe("unsupported");
    expect(voiceAllowed(`[Voice note] ${text}`, "I can help you with your account.")).toBe(false);
  });

  it.each([
    ["muraho, amakuru yanyu?", "Muraho neza, ni meza cyane.", "text"],
    ["how much is hosting?", "Hosting starts at the listed plan price.", "audio"],
    ["bonjour, combien coûte un site ?", "Bonjour, cela dépend du projet.", "audio"],
    ["please write it", "I can help you with your account.", "text"],
    ["bonjour, écris la réponse", "Bonjour, je peux vous aider.", "text"],
    ["how can you help me?", "Muraho, nshobora kugufasha.", "text"],
  ])("sends exactly one %s reply", async (input, reply, type) => {
    const requests: { type: string; text?: { body: string } }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url, init: RequestInit) => {
      requests.push(JSON.parse(String(init.body)));
      return Response.json({ messages: [{ id: "accepted-message" }] });
    }));
    const result = await sendMirroredReply("250700000000", reply, `[Voice note] ${input}`);
    expect(result).toEqual({ ok: true, id: "accepted-message" });
    expect(requests).toHaveLength(1);
    expect(requests[0]?.type).toBe(type);
    if (type === "text") {
      expect(requests[0]?.text?.body).toBe(reply);
      expect(mocks.synthesize).not.toHaveBeenCalled();
    } else expect(mocks.synthesize).toHaveBeenCalledWith(reply);
  });

  it("keeps typed English messages as text", () => {
    expect(voiceAllowed("Hello, can you help me?", "I can help you with your account.")).toBe(false);
  });

  it("falls back to one text reply if eligible voice generation fails", async () => {
    mocks.synthesize.mockRejectedValue(new Error("unavailable"));
    const fetcher = vi.fn(async () => Response.json({ messages: [{ id: "text-fallback" }] }));
    vi.stubGlobal("fetch", fetcher);
    expect(await sendMirroredReply("250700000000", "I can help you with your account.", "[Voice note] Can you help me?"))
      .toEqual({ ok: true, id: "text-fallback" });
    expect(fetcher).toHaveBeenCalledTimes(1);
    const init = fetcher.mock.calls[0] as unknown as [string, RequestInit] | undefined;
    expect(JSON.parse(String(init?.[1].body)).type).toBe("text");
  });

  it("blocks Kinyarwanda synthesis before accessing any provider or cloned voice", async () => {
    const voice = await vi.importActual<typeof import("../src/lib/whatsapp/voice.server")>("../src/lib/whatsapp/voice.server");
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    await expect(voice.synthesizeVoiceNote("Muraho, amakuru yanyu?")).rejects.toThrow("written replies");
    expect(fetcher).not.toHaveBeenCalled();
  });
});