import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ executive: vi.fn(), status: vi.fn(), relay: vi.fn(), generate: vi.fn(), send: vi.fn(), from: vi.fn() }));
vi.mock('@tanstack/react-router', () => ({ createFileRoute: () => (options: unknown) => ({ options }) }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { from: mocks.from } }));
vi.mock('@/lib/whatsapp/executive.server', () => ({ handleExecutiveInbound: mocks.executive, reconcileExecutiveStatuses: mocks.status }));
vi.mock('@/lib/verify/verify.server', () => ({ confirmVerification: async () => null }));
vi.mock('@/lib/whatsapp/relay.server', () => ({ checkStaffRelay: mocks.relay }));
vi.mock('@/lib/whatsapp/reply.server', () => ({ generateWhatsAppReply: mocks.generate }));
vi.mock('@/lib/whatsapp/gateway.server', () => ({ sendWhatsAppText: mocks.send, sendTypingIndicator: async () => {}, sendMirroredReply: mocks.send }));
import { Route } from '../src/routes/api/public/whatsapp/webhook';

type InboxRow = { delivery_id: string; event: string; payload: unknown; processed_at: string | null; processing_error: string | null; next_attempt_at: string };
let inbox: InboxRow[] = [];
let failInsert = false;
const post = (Route as unknown as { options: { server: { handlers: { POST: (input: { request: Request }) => Promise<Response> } } } }).options.server.handlers.POST;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('WHATSAPP_API_KEY', 'test-webhook-secret');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-backend-key');
  inbox = []; failInsert = false;
  mocks.executive.mockResolvedValue(true);
  mocks.status.mockResolvedValue(true);
  mocks.relay.mockResolvedValue({ handled: false });
  mocks.from.mockImplementation((table: string) => {
    let fields: Record<string, unknown> | null = null;
    let inserting = false, single = false;
    let rows = table === 'whatsapp_webhook_events' ? inbox : [];
    const query = {
      select: () => query,
      eq: (key: keyof InboxRow, value: unknown) => { rows = rows.filter(r => r[key] === value); return query; },
      neq: (key: keyof InboxRow, value: unknown) => { rows = rows.filter(r => r[key] !== value); return query; },
      is: (key: keyof InboxRow, value: unknown) => { rows = rows.filter(r => r[key] === value); return query; },
      lte: (key: 'next_attempt_at', value: string) => { rows = rows.filter(r => r[key] <= value); return query; },
      order: () => query,
      limit: (n: number) => { rows = rows.slice(0, n); return query; },
      maybeSingle: () => { single = true; return query; },
      insert: (input: Record<string, unknown>) => { fields = input; inserting = true; return query; },
      update: (input: Record<string, unknown>) => { fields = input; return query; },
      then: (resolve: (value: unknown) => unknown) => {
        if (inserting && failInsert) return Promise.resolve({ data: null, error: { message: 'storage unavailable' } }).then(resolve);
        if (inserting && fields) inbox.push({ processed_at: null, processing_error: null, next_attempt_at: new Date().toISOString(), ...fields } as InboxRow);
        else if (fields) rows.forEach(row => Object.assign(row, fields));
        return Promise.resolve({ data: single ? rows[0] ?? null : rows, error: null }).then(resolve);
      },
    };
    return query;
  });
});

async function request(event = 'whatsapp.message', valid = true, id = 'signed-test'): Promise<Request> {
  const body = JSON.stringify({ entry: [{ changes: [{ value: {
    messages: [{ id: 'inbound-test', from: '250795822290', type: 'text', text: { body: 'tell +250727400680 Bring your ID.' }, context: { id: 'forwarded-lead' } }],
    statuses: [{ id: 'outbound-test', status: 'delivered', timestamp: '1796572800' }],
  } }] }] });
  const timestamp = String(Date.now());
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode('test-webhook-secret'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = await crypto.subtle.sign('HMAC', key, encoder.encode(`${timestamp}.${body}`));
  const signature = 'sha256=' + Array.from(new Uint8Array(bytes)).map(b => b.toString(16).padStart(2, '0')).join('');
  return new Request('http://localhost/api/public/whatsapp/webhook', { method: 'POST', body, headers: {
    'content-type': 'application/json', 'x-lovable-delivery': id, 'x-lovable-event': event,
    'x-lovable-timestamp': timestamp, 'x-lovable-signature': valid ? signature : 'invalid',
  } });
}

describe('signed executive webhook integration', () => {
  it('rejects an unsigned CEO claim before commands or storage', async () => {
    expect((await post({ request: await request('whatsapp.message', false) })).status).toBe(401);
    expect(mocks.executive).not.toHaveBeenCalled();
    expect(inbox).toHaveLength(0);
  });
  it('stores a signed message, executes the CEO command before relay/AI, and skips a completed retry', async () => {
    expect((await post({ request: await request() })).status).toBe(200);
    expect(mocks.executive).toHaveBeenCalledWith(expect.anything(), '250795822290', 'inbound-test', 'tell +250727400680 Bring your ID.', 'forwarded-lead');
    expect(inbox[0]?.processed_at).toBeTruthy();
    expect(mocks.relay).not.toHaveBeenCalled();
    expect(mocks.generate).not.toHaveBeenCalled();
    await post({ request: await request() });
    expect(mocks.executive).toHaveBeenCalledTimes(1);
  });
  it('returns a failure if durable receipt fails and never executes the command', async () => {
    failInsert = true;
    expect((await post({ request: await request() })).status).toBe(500);
    expect(mocks.executive).not.toHaveBeenCalled();
  });
  it('retains a failed command for recovery and resumes it on new traffic', async () => {
    mocks.executive.mockRejectedValueOnce(new Error('temporary failure'));
    expect((await post({ request: await request() })).status).toBe(500);
    expect(inbox[0]?.processed_at).toBeNull();
    expect(inbox[0]?.processing_error).toBe('temporary failure');
    const failed = inbox[0];
    if (!failed) throw new Error('Missing pending delivery');
    failed.next_attempt_at = new Date(0).toISOString();
    expect((await post({ request: await request('whatsapp.unknown', true, 'new-traffic') })).status).toBe(200);
    expect(failed.processed_at).toBeTruthy();
    expect(mocks.executive).toHaveBeenCalledTimes(2);
  });
  it('processes a stored executive delivery callback without requiring a guest conversation', async () => {
    expect((await post({ request: await request('whatsapp.status') })).status).toBe(200);
    expect(mocks.status).toHaveBeenCalledWith(expect.anything(), 'outbound-test', [{ id: 'outbound-test', status: 'delivered', timestamp: '1796572800' }]);
    expect(inbox[0]?.processed_at).toBeTruthy();
  });
});