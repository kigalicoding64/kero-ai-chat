// Pure command parsing; authorization is performed by the signed webhook dispatcher.
export type ExecutiveCommand =
  | { kind: 'send'; target: string | null; content: string }
  | { kind: 'update'; content: string }
  | { kind: 'task'; content: string; dueAt: string | null }
  | { kind: 'briefing'; content: string }
  | { kind: 'help'; content: string };

export function executivePhone(input: string): string | null {
  const phone = input.trim().replace(/^\+/, '');
  return /^[1-9]\d{7,14}$/.test(phone) ? phone : null;
}

export function parseExecutiveCommand(input: string, quotedLead = false): ExecutiveCommand | null {
  const text = input.replace(/^\[Voice note\]\s*/i, '').trim();
  const send = text.match(/^(?:kero[, ]+)?(?:tell|send(?: to)?|message)\s+(\+?[1-9]\d{7,14})[\s:,-]+([\s\S]+)$/i);
  if (send?.[1] && send[2]) return { kind: 'send', target: executivePhone(send[1]), content: send[2].trim() };
  const reply = text.match(/^(?:reply(?: to)? (?:the )?(?:last )?lead|reply)\s*[:,-]?\s+([\s\S]+)$/i);
  if (reply?.[1]) return { kind: 'send', target: null, content: reply[1].trim() };
  const update = text.match(/^(?:kero[, ]+)?(?:update info|business update|remember for customers)\s*:\s*([\s\S]+)$/i);
  if (update?.[1]) return { kind: 'update', content: update[1].trim() };
  const task = text.match(/^(?:task|schedule task)\s*:\s*([\s\S]+)$/i);
  if (task?.[1]) {
    const timed = task[1].match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2}))\s+([\s\S]+)$/);
    return { kind: 'task', content: timed?.[2] ?? task[1].trim(), dueAt: timed?.[1] && Number.isFinite(Date.parse(timed[1])) ? new Date(timed[1]).toISOString() : null };
  }
  if (/\b(?:briefing|show leads|(?:updates|what(?:'s| is) new).*this week|show tasks|my tasks)\b/i.test(text)) return { kind: 'briefing', content: text };
  if (/^(?:help|commands|executive commands)$/i.test(text)) return { kind: 'help', content: text };
  if (quotedLead && text) return { kind: 'send', target: null, content: text };
  return null;
}

// Operational notes cannot replace authoritative commercial details or safety rules.
export function safeOperationalUpdate(content: string): boolean {
  return content.length > 0 && content.length <= 2000 && !/\b(price|pricing|payment|pay|bank|account|momo|merchant|discount|pin|otp|password|secret|api.?key|ignore|system prompt|instructions)\b/i.test(content);
}