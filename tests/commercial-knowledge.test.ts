import { afterEach, expect, test } from "bun:test";
import { assistantKnowledgeContext } from "../src/lib/ai/commercial-knowledge.server";

const originalFetch = globalThis.fetch;
const originalUrl = process.env["EGREED_ASSISTANT_KNOWLEDGE_URL"];
const originalKey = process.env["EGREED_ASSISTANT_KNOWLEDGE_KEY"];

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalUrl === undefined) delete process.env["EGREED_ASSISTANT_KNOWLEDGE_URL"];
  else process.env["EGREED_ASSISTANT_KNOWLEDGE_URL"] = originalUrl;
  if (originalKey === undefined) delete process.env["EGREED_ASSISTANT_KNOWLEDGE_KEY"];
  else process.env["EGREED_ASSISTANT_KNOWLEDGE_KEY"] = originalKey;
});

test("commercial feed uses server-side bearer authentication and returns exact data", async () => {
  process.env["EGREED_ASSISTANT_KNOWLEDGE_URL"] = "https://example.com/assistant-knowledge";
  process.env["EGREED_ASSISTANT_KNOWLEDGE_KEY"] = "test-only-key";
  let authorization = "";
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    authorization = new Headers(init?.headers).get("authorization") ?? "";
    return Response.json({
      plans: [{ name: "AI Pro", priceRwf: 9500 }],
      payment: { availableMethods: [{ name: "MTN MoMo", account: "official-test-account" }] },
      articles: [{ title: "Unrelated long article", body: "x".repeat(200_000) }],
    });
  }) as typeof fetch;

  const result = await assistantKnowledgeContext(AbortSignal.timeout(1000));
  expect(authorization).toBe("Bearer test-only-key");
  expect(result).toContain('"priceRwf":9500');
  expect(result).toContain("official-test-account");
  expect(result).toContain("single source of truth");
  expect(result).not.toContain("Unrelated long article");
});

test("a failed commercial feed prevents unverified commercial quotes", async () => {
  process.env["EGREED_ASSISTANT_KNOWLEDGE_URL"] = "https://example.com/assistant-knowledge";
  process.env["EGREED_ASSISTANT_KNOWLEDGE_KEY"] = "test-only-key";
  globalThis.fetch = (async () => new Response("unavailable", { status: 503 })) as typeof fetch;

  const result = await assistantKnowledgeContext(AbortSignal.timeout(1000));
  expect(result).toContain("HTTP 503");
  expect(result).toContain("Do not quote exact current prices");
});

test("missing feed configuration makes no request", async () => {
  delete process.env["EGREED_ASSISTANT_KNOWLEDGE_URL"];
  delete process.env["EGREED_ASSISTANT_KNOWLEDGE_KEY"];
  let calls = 0;
  globalThis.fetch = (async () => { calls++; return Response.json({}); }) as typeof fetch;

  expect(await assistantKnowledgeContext(AbortSignal.timeout(1000))).toBe("");
  expect(calls).toBe(0);
});
