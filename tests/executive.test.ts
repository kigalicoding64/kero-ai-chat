import { beforeEach, describe, expect, it, vi } from 'vitest';
import { executivePhone, parseExecutiveCommand, safeOperationalUpdate } from '../src/lib/whatsapp/executive-commands';
import { executiveIdentity, handleExecutiveInbound, operationalContext, reconcileExecutiveStatuses } from '../src/lib/whatsapp/executive.server';

const gateway = vi.hoisted(() => ({ send: vi.fn(), configured: vi.fn(() => true) }));
vi.mock('../src/lib/whatsapp/gateway.server', () => ({ sendWhatsAppText: gateway.send, whatsappConfigured: gateway.configured }));
const CEO = '250795822290';
const CLIENT = '250727400680';
type Row = Record<string, any>;

// In-memory query adapter exercises the dispatcher, not just its parser.
function database() {
  const tables: Record<string, Row[]> = {
    kero_executives: [{ phone: CEO, display_name: 'Mr. Brayan Shema', enabled: true }],
    kero_executive_actions: [], whatsapp_webhook_events: [],
  };
  const from = (table: string) => {
    let operation = 'select', values: Row = {}, ignore = false, single = false, cap = Infinity;
    const filters: ((row: Row) => boolean)[] = [];
    let order: { column: string; ascending: boolean } | null = null;
    const execute = () => {
      const source = tables[table] ?? [];
      if (operation === 'insert' || operation === 'upsert') {
        if (!ignore || !source.some(r => r['inbound_id'] === values['inbound_id'])) source.push({
          id: `action-${source.length}`, created_at: new Date().toISOString(), state: 'pending', delivery_status: 'accepted',
          delivery_times: {}, confirmation_id: null, provider_id: null, ...values,
        });
      }
      let rows = source.filter(row => filters.every(filter => filter(row)));
      if (operation === 'update') rows.forEach(row => Object.assign(row, values));
      if (order) {
        const sorting = order;
        rows = [...rows].sort((a, b) => String(a[sorting.column]).localeCompare(String(b[sorting.column])) * (sorting.ascending ? 1 : -1));
      }
      rows = rows.slice(0, cap);
      return { data: single ? rows[0] ?? null : rows, error: null };
    };
    const query = {
      select: (_columns?: string) => query,
      eq: (key: string, value: unknown) => { filters.push(row => row[key] === value); return query; },
      contains: (_key: string, _value: unknown) => query,
      in: (key: string, list: unknown[]) => { filters.push(row => list.includes(row[key])); return query; },
      gte: (key: string, value: string) => { filters.push(row => row[key] >= value); return query; },
      order: (column: string, options: { ascending: boolean }) => { order = { column, ascending: options.ascending }; return query; },
      limit: (n: number) => { cap = n; return query; },
      update: (fields: Row) => { operation = 'update'; values = fields; return query; },
      insert: (fields: Row) => { operation = 'insert'; values = fields; return query; },
      upsert: (fields: Row, options: { ignoreDuplicates: boolean }) => { operation = 'upsert'; values = fields; ignore = options.ignoreDuplicates; return query; },
      maybeSingle: () => { single = true; return query; },
      single: () => { single = true; return query; },
      then: (resolve: (result: ReturnType<typeof execute>) => unknown) => Promise.resolve(execute()).then(resolve),
    };
    return query;
  };
  const rpc = vi.fn(async (_name: string, args: Row) => {
    for (const row of tables['kero_executive_actions'] ?? []) {
      if (row['provider_id'] !== args['_provider_id']) continue;
      const ranks = ['accepted', 'sent', 'delivered', 'read', 'failed'];
      if (ranks.indexOf(args['_status']) > ranks.indexOf(row['delivery_status'])) row['delivery_status'] = args['_status'];
      if (args['_timestamp'] && !row['delivery_times'][args['_status']]) row['delivery_times'][args['_status']] = args['_timestamp'];
      if (args['_status'] === 'failed') row['error'] = args['_error'];
    }
    return { data: null, error: null };
  });
  return { tables, rpc, admin: { from, rpc } as unknown as Parameters<typeof handleExecutiveInbound>[0] };
}

beforeEach(() => {
  gateway.send.mockReset().mockImplementation(async () => ({ ok: true, id: `wamid-${gateway.send.mock.calls.length}` }));
  gateway.configured.mockReturnValue(true);
});

describe('executive authorization and actions', () => {
  it('recognizes the registered CEO, not a guest or a disabled executive', async () => {
    const db = database();
    expect(executivePhone('+250795822290')).toBe(CEO);
    expect(await executiveIdentity(db.admin, '+250795822290')).toBe('Mr. Brayan Shema');
    expect(await handleExecutiveInbound(db.admin, CLIENT, 'guest', `tell +${CEO} hello`)).toBe(false);
    expect(gateway.send).not.toHaveBeenCalled();
    const executive = db.tables['kero_executives']?.[0];
    if (!executive) throw new Error('Missing fixture');
    executive['enabled'] = false;
    expect(await executiveIdentity(db.admin, CEO)).toBeNull();
  });
  it('sends the exact CEO instruction to +250727400680 and confirms without claiming delivery', async () => {
    const db = database();
    await handleExecutiveInbound(db.admin, CEO, 'send-1', 'tell +250727400680 Bring your ID and charged laptop after 2 PM.');
    expect(gateway.send).toHaveBeenNthCalledWith(1, CLIENT, 'Bring your ID and charged laptop after 2 PM.');
    expect(gateway.send.mock.calls[1]?.[1]).toContain('Sent to +250727400680.');
    expect(gateway.send.mock.calls[1]?.[1]).toContain('delivery is not yet confirmed');
    await handleExecutiveInbound(db.admin, CEO, 'send-1', 'tell +250727400680 Bring your ID and charged laptop after 2 PM.');
    expect(gateway.send).toHaveBeenCalledTimes(2);
  });
  it('does not repeat a client send when the CEO confirmation failed', async () => {
    const db = database();
    gateway.send.mockResolvedValueOnce({ ok: true, id: 'client-send' }).mockResolvedValueOnce({ ok: false, error: '503' });
    await expect(handleExecutiveInbound(db.admin, CEO, 'retry', `tell +${CLIENT} Hello`)).rejects.toThrow('503');
    await handleExecutiveInbound(db.admin, CEO, 'retry', `tell +${CLIENT} Hello`);
    expect(gateway.send.mock.calls.filter(call => call[0] === CLIENT)).toHaveLength(1);
  });
  it('keeps ambiguous send outcomes unresolved instead of resending', async () => {
    const db = database();
    gateway.send.mockRejectedValueOnce(new Error('timeout'));
    await handleExecutiveInbound(db.admin, CEO, 'timeout', `tell +${CLIENT} Hello`);
    expect(db.tables['kero_executive_actions']?.[0]?.['state']).toBe('uncertain');
    await handleExecutiveInbound(db.admin, CEO, 'timeout', `tell +${CLIENT} Hello`);
    expect(gateway.send.mock.calls.filter(call => call[0] === CLIENT)).toHaveLength(1);
  });
  it('reports Meta rejection rather than claiming a message was sent', async () => {
    const db = database();
    gateway.send.mockResolvedValueOnce({ ok: false, error: '400: outside customer-service window' });
    await handleExecutiveInbound(db.admin, CEO, 'rejected', `tell +${CLIENT} Hello`);
    expect(gateway.send.mock.calls[1]?.[1]).toContain('Not sent to +250727400680');
    expect(gateway.send.mock.calls[1]?.[1]).toContain('approved template');
  });
  it('routes a quoted forwarded lead and an explicit last-lead reply', async () => {
    const db = database();
    db.tables['kero_executive_actions']?.push({ id: 'lead', kind: 'lead', target_phone: CLIENT, provider_id: 'forwarded-lead', state: 'accepted', created_at: new Date().toISOString() });
    await handleExecutiveInbound(db.admin, CEO, 'quoted', 'Come after 2 PM.', 'forwarded-lead');
    expect(gateway.send).toHaveBeenNthCalledWith(1, CLIENT, 'Come after 2 PM.');
    await handleExecutiveInbound(db.admin, CEO, 'last', 'reply lead: Bring your ID.');
    expect(gateway.send).toHaveBeenNthCalledWith(3, CLIENT, 'Bring your ID.');
  });
  it('does not send to an invented client when no lead exists', async () => {
    const db = database();
    await handleExecutiveInbound(db.admin, CEO, 'missing', 'reply lead: Hello');
    expect(gateway.send).toHaveBeenCalledTimes(1);
    expect(gateway.send.mock.calls[0]?.[0]).toBe(CEO);
    expect(gateway.send.mock.calls[0]?.[1]).toContain('No forwarded lead');
  });
  it('persists operational updates for future customer replies', async () => {
    const db = database();
    await handleExecutiveInbound(db.admin, CEO, 'update', 'update info: Office visits start after 2 PM. Bring your ID.');
    expect(await operationalContext(db.admin)).toContain('Office visits start after 2 PM. Bring your ID.');
  });
  it('refuses to overwrite commercial pricing through an executive note', async () => {
    const db = database();
    await handleExecutiveInbound(db.admin, CEO, 'price', 'update info: price is 200 RWF');
    expect(db.tables['kero_executive_actions']).toHaveLength(0);
    expect(safeOperationalUpdate('payment to my momo account')).toBe(false);
  });
  it('saves an ISO dated task as a plan, not an automatic reminder', async () => {
    const db = database();
    await handleExecutiveInbound(db.admin, CEO, 'task', 'schedule task: 2026-12-07T14:00+02:00 Meet the client');
    expect(db.tables['kero_executive_actions']?.[0]?.['due_at']).toBe('2026-12-07T12:00:00.000Z');
    expect(gateway.send.mock.calls[0]?.[1]).toContain('not an automatic reminder');
  });
  it('returns recorded updates and tasks in the weekly briefing', async () => {
    const db = database();
    await handleExecutiveInbound(db.admin, CEO, 'task', 'task: Prepare client quote');
    await handleExecutiveInbound(db.admin, CEO, 'brief', "Kero, what's new this week?");
    expect(gateway.send.mock.calls[1]?.[1]).toContain('Prepare client quote');
    expect(gateway.send.mock.calls[1]?.[1]).toContain('Last 7 days');
  });
  it('parses voice-transcribed direct commands', () => {
    expect(parseExecutiveCommand('[Voice note] tell +250727400680 Hello')).toEqual({ kind: 'send', target: CLIENT, content: 'Hello' });
  });
  it('reconciles callbacks stored before the send record and preserves provider times', async () => {
    const db = database();
    db.tables['whatsapp_webhook_events']?.push({ event: 'whatsapp.status', payload: { entry: [{ changes: [{ value: { statuses: [
      { id: 'outbound', status: 'read', timestamp: '1796572800' },
      { id: 'outbound', status: 'sent', timestamp: '1796572700' },
    ] } }] }] } });
    expect(await reconcileExecutiveStatuses(db.admin, 'outbound')).toBe(false);
    db.tables['kero_executive_actions']?.push({ id: 'out', provider_id: 'outbound', delivery_status: 'accepted', delivery_times: {} });
    expect(await reconcileExecutiveStatuses(db.admin, 'outbound')).toBe(true);
    const row = db.tables['kero_executive_actions']?.[0];
    expect(row?.['delivery_status']).toBe('read');
    expect(row?.['delivery_times']['sent']).toBe(new Date(1796572700000).toISOString());
    await reconcileExecutiveStatuses(db.admin, 'outbound');
    expect(row?.['delivery_times']['read']).toBe(new Date(1796572800000).toISOString());
  });
});