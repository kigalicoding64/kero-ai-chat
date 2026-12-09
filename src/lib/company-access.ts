import { z } from 'zod';

export const COMPANY_ROLES = ['ceo', 'operations_manager', 'accountant', 'project_manager', 'sales', 'field_staff'] as const;
export const companyPin = z.string().regex(/^\d{6}$/, 'Use a six-digit company access PIN.');
export const companySchema = z.object({
  name: z.string().trim().min(2).max(100),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/, 'Use 3–30 letters, digits, underscores or hyphens.'),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, 'Use a three-letter currency code.'),
  timezone: z.string().max(80).refine(value => {
    try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
  }, 'Choose a valid timezone.'),
});
export const memberSchema = z.object({
  companyId: z.string().uuid(), phone: z.string().trim().transform(value => value.replace(/[\s()+-]/g, ''))
    .pipe(z.string().regex(/^[1-9]\d{7,14}$/, 'Use the full international WhatsApp number.')),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_.-]{2,40}$/),
  displayName: z.string().trim().min(2).max(100), role: z.enum(COMPANY_ROLES), pin: companyPin,
});

/** Redact credentials before durable inbox storage, never before live verification. */
export function redactCompanyPins<T>(payload: T): T {
  const copy = structuredClone(payload);
  const body = copy as { entry?: { changes?: { value?: { messages?: { text?: { body?: string } }[] } }[] }[] };
  for (const entry of body?.entry ?? []) for (const change of entry.changes ?? []) {
    for (const message of change.value?.messages ?? []) {
      if (message.text?.body && /^(?:PIN[ :]+\d{4,8}|\d{6})$/i.test(message.text.body.trim())) {
        message.text.body = 'PIN [redacted]';
      }
    }
  }
  return copy;
}