import { franc } from "franc-min";
import { detectConversationSignals } from "../ai/kinyarwanda/retrieval.server";

export type VoiceLanguage = "en" | "fr" | "unsupported";

/** Conservative allowlist: uncertain or mixed Kinyarwanda speech stays written. */
export function voiceLanguage(text: string): VoiceLanguage {
  const clean = text.replace(/^\[Voice note\]\s*/i, "").trim();
  if (detectConversationSignals([{ role: "user", content: clean }]).kinyarwanda) return "unsupported";
  if (/\b(habari|asante|nataka|tafadhali|kiswahili|kinyarwanda)\b/i.test(clean)) return "unsupported";
  const words = clean.toLowerCase().match(/[\p{L}]+/gu) ?? [];
  const english = new Set(["hello", "hi", "thanks", "thank", "please", "how", "what", "when", "where", "you", "your", "the", "is", "are", "can", "help", "much", "with", "my", "hosting"]);
  const french = new Set(["bonjour", "bonsoir", "merci", "salut", "combien", "coûte", "je", "vous", "votre", "avec", "est", "pour", "peux", "aider", "cela", "dépend", "du", "projet"]);
  const en = words.filter((word) => english.has(word)).length;
  const fr = words.filter((word) => french.has(word)).length;
  if (en >= 2 && fr === 0) return "en";
  if (fr >= 2 && en === 0) return "fr";
  if (words.length === 1) {
    if (/^(hello|hi|thanks)$/i.test(clean)) return "en";
    if (/^(bonjour|bonsoir|merci|salut)$/i.test(clean)) return "fr";
  }
  if (clean.length < 40) return "unsupported";
  const language = franc(clean);
  return language === "eng" ? "en" : language === "fra" ? "fr" : "unsupported";
}

export function wantsText(text: string): boolean {
  return /\b(text|txt|write|written|type it|in writing|andika|nyandikira|mu nyandiko|texte|écri\w*|ecri\w*|maandishi|andikia)\b/i.test(text);
}

export function voiceAllowed(inbound: string, reply: string): boolean {
  if (!inbound.startsWith("[Voice note]") || wantsText(inbound)) return false;
  const language = voiceLanguage(inbound);
  return language !== "unsupported" && voiceLanguage(reply) === language;
}