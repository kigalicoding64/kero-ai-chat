import { beforeEach, describe, expect, it, vi } from 'vitest';
import { conversationTurns, supportConversationNumber } from '../src/lib/whatsapp/conversation.server';

const mocks = vi.hoisted(() => ({ from: vi.fn(), generate: vi.fn(), send: vi.fn() }));
vi.mock('@tanstack/react-router', () => ({ createFileRoute: () => (options: unknown) => ({ options }) }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { from: mocks.from } }));
vi.mock('@/lib/whatsapp/executive.server', () => ({ handleExecutiveInbound: async () => false, reconcileExecutiveStatuses: async () => false }));
vi.mock('@/lib/verify/verify.server', () => ({ confirmVerification: async () => null }));
vi.mock('@/lib/whatsapp/relay.server', () => ({ checkStaffRelay: async () => ({ handled: false }) }));
vi.mock('@/lib/whatsapp/reply.server', () => ({ generateWhatsAppReply: mocks.generate }));
vi.mock('@/lib/whatsapp/gateway.server', () => ({ sendWhatsAppText: mocks.send, sendTypingIndicator: async () => {}, sendMirroredReply: mocks.send }));
import { Route } from '../src/routes/api/public/whatsapp/webhook';

type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;
let sequence: number;
const post = (Route as unknown as { options: { server: { handlers: { POST: (input: { request: Request }) => Promise<Response> } } } }).options.server.handlers.POST;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('WHATSAPP_API_KEY', 'test-webhook-secret');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-backend-key');
  sequence = 0;
  tables = { whatsapp_numbers: [{ id: 'support-number', user_id: 'support-owner', phone_e164: '0794433166', auto_reply: true }] };
  mocks.generate.mockResolvedValue('Meeting details noted.');
  mocks.send.mockImplementation(async () => ({ ok: true, id: `outbound-${++sequence}` }));
  mocks.from.mockImplementation((table: string) => {
    const stored = tables[table] ?? (tables[table] = []);
    let rows = [...stored], fields: Row | null = null, insert = false, single = false;
    const query = {
      select: () => query,
      eq: (key: string, value: unknown) => { rows = rows.filter(row => row[key] === value); return query; },
      neq: (key: string, value: unknown) => { rows = rows.filter(row => row[key] !== value); return query; },
      in: (key: string, values: unknown[]) => { rows = rows.filter(row => values.includes(row[key])); return query; },
      is: (key: string, value: unknown) => { rows = rows.filter(row => row[key] === value); return query; },
      gt: (key: string, value: string) => { rows = rows.filter(row => String(row[key]) > value); return query; },
      gte: (key: string, value: string) => { rows = rows.filter(row => String(row[key]) >= value); return query; },
      lte: (key: string, value: string) => { rows = rows.filter(row => String(row[key]) <= value); return query; },
      order: (key: string, options: { ascending: boolean }) => { rows.sort((a, b) => String(a[key]).localeCompare(String(b[key])) * (options.ascending ? 1 : -1)); return query; },
      limit: (n: number) => { rows = rows.slice(0, n); return query; },
      maybeSingle: () => { single = true; return query; },
      single: () => { single = true; return query; },
      insert: (input: Row) => { fields = input; insert = true; return query; },
      update: (input: Row) => { fields = input; return query; },
      then: (resolve: (value: unknown) => unknown) => {
        if (insert && fields) {
          const row = { id: `row-${++sequence}`, created_at: new Date(Date.now() + sequence).toISOString(), processed_at: null, next_attempt_at: new Date().toISOString(), ...fields };
          stored.push(row); rows = [row];
        } else if (fields) rows.forEach(row => Object.assign(row, fields));
        return Promise.resolve({ data: single ? rows[0] ?? null : rows, error: null }).then(resolve);
      },
    };
    return query;
  });
});

async function signedMessage(from: string, text: string, id: string) {
  const body = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from, id, type: 'text', text: { body: text } }] } }] }] });
  const timestamp = String(Date.now());
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode('test-webhook-secret'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(`${timestamp}.${body}`));
  return post({ request: new Request('http://localhost/api/public/whatsapp/webhook', { method: 'POST', body, headers: {
    'x-lovable-delivery': id, 'x-lovable-event': 'whatsapp.message', 'x-lovable-timestamp': timestamp,
    'x-lovable-signature': 'sha256=' + Array.from(new Uint8Array(signature)).map(byte => byte.toString(16).padStart(2, '0')).join(''),
  } }) });
}

describe('guest WhatsApp memory', () => {
  it('remembers Ingrid and her meeting on the next turn, saves accepted replies, and skips a completed retry', async () => {
    expect((await signedMessage('250782066191', 'I am Ingrid, meeting tomorrow at 2 PM about cloud storage.', 'first')).status).toBe(200);
    expect((await signedMessage('250782066191', 'Send it to team', 'second')).status).toBe(200);
    expect(mocks.generate.mock.calls[1]?.[0]).toEqual([
      { role: 'user', content: 'I am Ingrid, meeting tomorrow at 2 PM about cloud storage.' },
      { role: 'assistant', content: 'Meeting details noted.' },
      { role: 'user', content: 'Send it to team' },
    ]);
    expect(tables['whatsapp_conversations']).toHaveLength(1);
    expect(tables['whatsapp_messages']?.filter(row => row['direction'] === 'outbound')).toEqual(expect.arrayContaining([expect.objectContaining({ status: 'accepted', user_id: 'support-owner', wa_message_id: expect.any(String) })]));
    await signedMessage('250782066191', 'Send it to team', 'second');
    expect(mocks.generate).toHaveBeenCalledTimes(2);
    expect(tables['whatsapp_numbers']).toHaveLength(1);
  });
  it('never loads one customer history into another customer reply', async () => {
    await signedMessage('250782066191', 'I am Ingrid, meeting at 2 PM', 'ingrid');
    await signedMessage('250727400680', 'Hi', 'other');
    expect(mocks.generate.mock.calls[1]?.[0]).toEqual([{ role: 'user', content: 'Hi' }]);
    expect(tables['whatsapp_conversations']).toHaveLength(2);
  });
  it('refuses to assign guest history to an unrelated or ambiguous owner', async () => {
    tables['whatsapp_numbers'] = [{ id: 'unrelated', user_id: 'other', phone_e164: '250727400680', auto_reply: true }];
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    await expect(supportConversationNumber(supabaseAdmin)).rejects.toThrow('unavailable');
    tables['whatsapp_numbers'] = [
      { id: 'one', user_id: 'owner1', phone_e164: '0794433166' },
      { id: 'two', user_id: 'owner2', phone_e164: '250794433166' },
    ];
    await expect(supportConversationNumber(supabaseAdmin)).rejects.toThrow('ambiguous');
  });
  it('excludes credentials and failed replies from conversation recall', () => {
    expect(conversationTurns([
      { direction: 'inbound', content: 'Send it to team' },
      { direction: 'outbound', content: 'It was sent', status: 'failed' },
      { direction: 'inbound', content: 'password: example-secret' },
      { direction: 'inbound', content: 'I am Ingrid' },
    ])).toEqual([{ role: 'user', content: 'I am Ingrid' }, { role: 'user', content: 'Send it to team' }]);
  });
});