import { sendWhatsAppText, whatsappConfigured } from './gateway.server';

type Admin = typeof import('@/integrations/supabase/client.server')['supabaseAdmin'];
type CompanyStatus = { id?: string; status?: string; timestamp?: string; errors?: { message?: string; title?: string }[] };

export async function reconcileCompanyStatuses(admin: Admin, providerId: string, current?: CompanyStatus[]): Promise<boolean> {
  const row = await admin.from('company_whatsapp_replies').select('inbound_id').eq('provider_id', providerId).maybeSingle();
  if (row.error) throw new Error(row.error.message);
  if (!row.data) return false;
  let statuses = current;
  if (!statuses) {
    const events = await admin.from('whatsapp_webhook_events').select('payload').eq('event', 'whatsapp.status')
      .contains('payload', { entry: [{ changes: [{ value: { statuses: [{ id: providerId }] } }] }] })
      .order('received_at', { ascending: true }).limit(100);
    if (events.error) throw new Error(events.error.message);
    statuses = (events.data ?? []).flatMap(event => {
      const body = event.payload as { entry?: { changes?: { value?: { statuses?: CompanyStatus[] } }[] }[] };
      return body.entry?.[0]?.changes?.[0]?.value?.statuses ?? [];
    });
  }
  for (const status of statuses) {
    if (status.id !== providerId || !status.status) continue;
    const timestamp = Number(status.timestamp) * 1000;
    const result = await admin.rpc('record_company_delivery', {
      _provider_id: providerId, _status: status.status, _error: status.errors?.[0]?.message ?? status.errors?.[0]?.title ?? '',
      ...(status.timestamp && Number.isFinite(timestamp) ? { _timestamp: new Date(timestamp).toISOString() } : {}),
    });
    if (result.error) throw new Error(result.error.message);
  }
  return true;
}

/** Must only receive sender identities from a verified WhatsApp webhook. Never calls AI. */
export async function handleCompanyInbound(admin: Admin, phone: string, inboundId: string, text: string): Promise<boolean> {
  const result = await admin.rpc('company_whatsapp_step', { _phone: phone, _text: text, _inbound_id: inboundId });
  if (result.error) throw new Error('Company access could not be checked.');
  const step = result.data as { handled?: boolean; state?: string; reply?: string } | null;
  if (!step?.handled) return false;
  if (!step.reply) throw new Error('Missing company reply.');
  if (step.state === 'accepted') return true;
  // Unknown outcomes remain visible for operator review, never silently resent.
  if (step.state === 'sending' || step.state === 'uncertain') throw new Error('Company reply send outcome requires review.');
  if (!whatsappConfigured()) throw new Error('WhatsApp is not connected.');
  const claim = await admin.from('company_whatsapp_replies').update({ state: 'sending', error: null })
    .eq('inbound_id', inboundId).in('state', ['pending', 'failed']).select('inbound_id').maybeSingle();
  if (claim.error) throw new Error('Company reply could not be claimed.');
  if (!claim.data) throw new Error('Company reply is already being processed.');
  let sent: Awaited<ReturnType<typeof sendWhatsAppText>>;
  try { sent = await sendWhatsAppText(phone, step.reply); }
  catch {
    const saved = await admin.from('company_whatsapp_replies').update({ state: 'uncertain', error: 'Send outcome unknown; review before resending.' }).eq('inbound_id', inboundId);
    if (saved.error) throw new Error('Company reply outcome could not be stored.');
    throw new Error('Company reply send outcome requires review.');
  }
  const saved = await admin.from('company_whatsapp_replies').update({
    state: sent.ok ? sent.id ? 'accepted' : 'uncertain' : 'failed',
    provider_id: sent.ok ? sent.id : null, error: sent.ok ? null : sent.error.slice(0, 500),
  }).eq('inbound_id', inboundId);
  if (saved.error) throw new Error('Company reply outcome could not be stored.');
  if (!sent.ok) throw new Error('Company reply was rejected by WhatsApp.');
  if (!sent.id) throw new Error('WhatsApp returned no company reply reference.');
  await reconcileCompanyStatuses(admin, sent.id);
  return true;
}