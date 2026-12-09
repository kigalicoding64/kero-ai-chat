import { createServerFn } from '@tanstack/react-start';
import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { companySchema, companyPin, memberSchema } from './company-access';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

async function assertCompanyAdmin(context: { supabase: SupabaseClient<Database>; userId: string }) {
  const result = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
  if (result.error || result.data !== true) throw new Error('Only platform administrators can manage companies.');
}

export const listCompanies = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertCompanyAdmin(context);
    const result = await context.supabase.from('company_workspaces').select('id,name,code,currency,timezone,is_active,created_at')
      .order('created_at', { ascending: false }).limit(100);
    if (result.error) throw new Error('Company workspaces could not be loaded.');
    return result.data;
  });
export const companiesOptions = () => queryOptions({ queryKey: ['company-workspaces'], queryFn: () => listCompanies() });

export const createCompany = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => companySchema.parse(input)).handler(async ({ context, data }) => {
    await assertCompanyAdmin(context);
    const result = await context.supabase.from('company_workspaces').insert(data).select('id').single();
    if (result.error) throw new Error(result.error.code === '23505' ? 'That company code is already in use.' : 'Could not create the company.');
    return result.data;
  });

export const changeCompanyStatus = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), active: z.boolean() }).parse(input))
  .handler(async ({ context, data }) => {
    await assertCompanyAdmin(context);
    const result = await context.supabase.from('company_workspaces').update({ is_active: data.active }).eq('id', data.id).select('id').single();
    if (result.error) throw new Error('Could not update company access.');
    return { ok: true };
  });

export const listCompanyMembers = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ companyId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    await assertCompanyAdmin(context);
    const result = await context.supabase.from('company_members')
      .select('id,company_id,phone,username,display_name,is_active,company_member_roles(role)')
      .eq('company_id', data.companyId).order('created_at', { ascending: false }).limit(100);
    if (result.error) throw new Error('Company members could not be loaded.');
    return result.data;
  });
export const membersOptions = (companyId: string) => queryOptions({
  queryKey: ['company-members', companyId], queryFn: () => listCompanyMembers({ data: { companyId } }),
});

export const addCompanyMember = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => memberSchema.parse(input)).handler(async ({ context, data }) => {
    await assertCompanyAdmin(context);
    const result = await context.supabase.rpc('provision_company_member', {
      _company_id: data.companyId, _phone: data.phone, _username: data.username,
      _display_name: data.displayName, _role: data.role, _pin: data.pin,
    });
    if (result.error) throw new Error(result.error.code === '23505' ? 'That number or username is already registered in this company.' : 'Could not register the member.');
    return { id: result.data };
  });

export const changeMemberAccess = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), active: z.boolean(), pin: z.union([companyPin, z.literal('')]).default('') }).parse(input))
  .handler(async ({ context, data }) => {
    await assertCompanyAdmin(context);
    const result = await context.supabase.rpc('change_company_member_access', { _member_id: data.id, _is_active: data.active, _pin: data.pin });
    if (result.error) throw new Error('Could not update member access.');
    return { ok: true };
  });