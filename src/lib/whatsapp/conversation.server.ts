// Reuse the support line's existing owner and RLS-scoped conversation tables.
type Admin = typeof import('@/integrations/supabase/client.server')['supabaseAdmin'];

export async function supportConversationNumber(admin: Admin) {
  const result = await admin.from('whatsapp_numbers')
    .select('id, user_id, auto_reply')
    .in('phone_e164', ['250794433166', '+250794433166', '0794433166']);
  if (result.error) throw new Error(result.error.message);
  const rows = result.data ?? [];
  const owners = new Set(rows.map(row => row.user_id));
  if (owners.size !== 1) throw new Error('Official support conversation owner is unavailable or ambiguous');
  const number = rows[0];
  if (!number) throw new Error('Official support conversation owner is unavailable');
  return number;
}

export function conversationTurns(rows: { direction: string; content: string; status?: string }[]) {
  return [...rows].reverse()
    .filter(row => row.status !== 'failed' && !/\b(password|passwd|api[_ -]?key|LOGIN\s+\S+@)\b/i.test(row.content))
    .map(row => ({
      role: row.direction === 'inbound' ? 'user' as const : 'assistant' as const,
      content: row.content,
    }));
}