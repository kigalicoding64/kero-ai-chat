import { createFileRoute, Link } from '@tanstack/react-router';
import { Suspense, useState } from 'react';
import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowLeft, Building2, Plus, UserPlus, LockKeyhole } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { COMPANY_ROLES } from '@/lib/company-access';
import { companiesOptions, membersOptions, createCompany, changeCompanyStatus, addCompanyMember, changeMemberAccess } from '@/lib/company.functions';

export const Route = createFileRoute('/_authenticated/companies')({
  head: () => ({ meta: [
    { title: 'Company workspaces — Kero | Egreed Technology' },
    { name: 'description', content: 'Manage company workspaces, registered WhatsApp members, and protected company access in Kero.' },
    { property: 'og:title', content: 'Company workspaces — Kero | Egreed Technology' },
    { property: 'og:description', content: 'Secure company and member access management for Kero.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(companiesOptions()),
  component: CompaniesPage,
  errorComponent: ({ error }) => <main className="mx-auto max-w-4xl p-6"><Link to="/admin" className="text-primary">Back to settings</Link><p className="mt-6 text-destructive">{error instanceof Error ? error.message : 'Company access could not be loaded.'}</p></main>,
});

function CompaniesPage() {
  const { data: companies } = useSuspenseQuery(companiesOptions());
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState('');
  const [name, setName] = useState(''); const [code, setCode] = useState('');
  const [currency, setCurrency] = useState('RWF'); const [timezone, setTimezone] = useState('Africa/Kigali');
  const add = useMutation({ mutationFn: useServerFn(createCompany), onSuccess: async result => {
    setName(''); setCode('');
    if (result && typeof result === 'object' && 'id' in result && typeof result.id === 'string') setSelectedId(result.id);
    await queryClient.invalidateQueries({ queryKey: ['company-workspaces'] });
  } });
  const status = useMutation({ mutationFn: useServerFn(changeCompanyStatus), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['company-workspaces'] }) });
  const selected = companies.find(company => company.id === selectedId) ?? companies[0];
  return <main className="mx-auto min-h-screen w-full max-w-5xl px-5 py-10">
    <Link to="/admin" className="inline-flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeft className="size-4" /> Settings</Link>
    <header className="my-7 flex items-center gap-3"><Building2 className="size-9 text-primary" /><h1 className="font-display text-2xl font-semibold">Company workspaces</h1></header>
    <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
      <aside className="space-y-2">
        <h2 className="mb-3 text-sm font-medium text-muted-foreground">Companies · {companies.length}</h2>
        {!companies.length && <p className="text-sm text-muted-foreground">No companies registered.</p>}
        {companies.map(company => <Button key={company.id} variant={selected?.id === company.id ? 'secondary' : 'ghost'} className="h-auto w-full justify-start whitespace-normal py-3 text-left" onClick={() => setSelectedId(company.id)}>
          <span className="min-w-0 break-words">{company.name}<span className="mt-1 block text-xs font-normal text-muted-foreground">{company.code} · {company.is_active ? 'Active' : 'Paused'}</span></span>
        </Button>)}
      </aside>
      <div className="min-w-0">
        <section className="border-b border-border pb-7">
          <h2 className="font-display text-lg font-semibold">Register a company</h2>
          <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={event => { event.preventDefault(); add.mutate({ data: { name, code, currency, timezone } }); }}>
            <div className="space-y-2"><Label htmlFor="company-name">Company name</Label><Input id="company-name" value={name} onChange={e => setName(e.target.value)} required minLength={2} maxLength={100} /></div>
            <div className="space-y-2"><Label htmlFor="company-code">Company code</Label><Input id="company-code" value={code} onChange={e => setCode(e.target.value.toUpperCase())} required pattern="[A-Z0-9_-]{3,30}" /></div>
            <div className="space-y-2"><Label htmlFor="company-currency">Currency</Label><Input id="company-currency" value={currency} onChange={e => setCurrency(e.target.value.toUpperCase())} required pattern="[A-Z]{3}" /></div>
            <div className="space-y-2"><Label htmlFor="company-timezone">Timezone</Label><Input id="company-timezone" value={timezone} onChange={e => setTimezone(e.target.value)} required /></div>
            <Button type="submit" disabled={add.isPending} className="sm:col-span-2 sm:justify-self-start"><Plus className="size-4" /> {add.isPending ? 'Registering…' : 'Register company'}</Button>
          </form>
          {add.isError && <p role="alert" className="mt-3 text-sm text-destructive">{add.error.message}</p>}
        </section>
        {selected && <section className="pt-7">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0"><h2 className="break-words font-display text-xl font-semibold">{selected.name}</h2><p className="mt-1 break-words text-sm text-muted-foreground">{selected.code} · {selected.currency} · {selected.timezone}</p><p className="mt-2 text-xs text-muted-foreground">Company access only · Operations and scheduled reports pending</p></div>
            <div className="flex items-center gap-2"><Label htmlFor="company-active">Active</Label><Switch id="company-active" checked={selected.is_active} disabled={status.isPending} onCheckedChange={active => status.mutate({ data: { id: selected.id, active } })} /></div>
          </div>
          {status.isError && <p role="alert" className="mb-3 text-sm text-destructive">{status.error.message}</p>}
          <Suspense fallback={<p className="text-muted-foreground">Loading members…</p>}><CompanyMembers key={selected.id} companyId={selected.id} /></Suspense>
        </section>}
      </div>
    </div>
  </main>;
}

function CompanyMembers({ companyId }: { companyId: string }) {
  const { data: members } = useSuspenseQuery(membersOptions(companyId));
  const queryClient = useQueryClient();
  const [displayName, setDisplayName] = useState(''); const [username, setUsername] = useState('');
  const [phone, setPhone] = useState(''); const [pin, setPin] = useState('');
  const [role, setRole] = useState<(typeof COMPANY_ROLES)[number]>('field_staff');
  const [resetId, setResetId] = useState(''); const [newPin, setNewPin] = useState('');
  const add = useMutation({ mutationFn: useServerFn(addCompanyMember), onSuccess: async () => {
    setDisplayName(''); setUsername(''); setPhone(''); setPin('');
    await queryClient.invalidateQueries({ queryKey: ['company-members', companyId] });
  } });
  const access = useMutation({ mutationFn: useServerFn(changeMemberAccess), onSuccess: async () => {
    setResetId(''); setNewPin(''); await queryClient.invalidateQueries({ queryKey: ['company-members', companyId] });
  } });
  return <>
    <h3 className="font-medium">Members · {members.length}</h3>
    <div className="my-4 divide-y divide-border">
      {!members.length && <p className="py-4 text-sm text-muted-foreground">No members registered.</p>}
      {members.map(member => <div key={member.id} className="py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0"><p className="break-words text-sm font-medium">{member.display_name}</p><p className="break-words text-xs text-muted-foreground">{member.username} · +{member.phone} · {member.company_member_roles?.role.replaceAll('_', ' ') ?? 'No role'}</p></div>
          <div className="flex items-center gap-3"><Button variant="ghost" size="icon" aria-label={`Reset PIN for ${member.display_name}`} title={`Reset PIN for ${member.display_name}`} onClick={() => { setResetId(member.id); setNewPin(''); }}><LockKeyhole className="size-4" /></Button>
            <Switch checked={member.is_active} aria-label={`Active access for ${member.display_name}`} disabled={access.isPending} onCheckedChange={active => access.mutate({ data: { id: member.id, active } })} />
          </div>
        </div>
        {resetId === member.id && <form className="mt-3 flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); access.mutate({ data: { id: member.id, active: member.is_active, pin: newPin } }); }}>
          <Input className="w-44" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required autoComplete="new-password" aria-label="New six-digit PIN" value={newPin} onChange={e => setNewPin(e.target.value)} />
          <Button type="submit" size="sm" disabled={access.isPending}>Save new PIN</Button><Button type="button" variant="ghost" size="sm" onClick={() => { setResetId(''); setNewPin(''); }}>Cancel</Button>
        </form>}
      </div>)}
    </div>
    {access.isError && <p role="alert" className="mb-4 text-sm text-destructive">{access.error.message}</p>}
    <h3 className="font-medium">Register a member</h3>
    <form className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={event => { event.preventDefault(); add.mutate({ data: { companyId, displayName, username, phone, pin, role } }); }}>
      <div className="space-y-2"><Label htmlFor="member-name">Full name</Label><Input id="member-name" value={displayName} onChange={e => setDisplayName(e.target.value)} required minLength={2} maxLength={100} /></div>
      <div className="space-y-2"><Label htmlFor="member-username">Username</Label><Input id="member-username" value={username} onChange={e => setUsername(e.target.value.toLowerCase())} required pattern="[a-z0-9_.-]{2,40}" /></div>
      <div className="space-y-2"><Label htmlFor="member-phone">WhatsApp number (international)</Label><Input id="member-phone" type="tel" value={phone} onChange={e => setPhone(e.target.value)} required /></div>
      <div className="space-y-2"><Label htmlFor="member-role">Company role</Label><Select value={role} onValueChange={value => { const found = COMPANY_ROLES.find(item => item === value); if (found) setRole(found); }}><SelectTrigger id="member-role"><SelectValue /></SelectTrigger><SelectContent>{COMPANY_ROLES.map(item => <SelectItem key={item} value={item}>{item.replaceAll('_', ' ')}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-2"><Label htmlFor="member-pin">Six-digit company access PIN</Label><Input id="member-pin" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={pin} onChange={e => setPin(e.target.value)} required autoComplete="new-password" /></div>
      <div className="flex items-end"><Button type="submit" disabled={add.isPending}><UserPlus className="size-4" /> {add.isPending ? 'Registering…' : 'Register member'}</Button></div>
    </form>
    {add.isError && <p role="alert" className="mt-3 text-sm text-destructive">{add.error.message}</p>}
    {add.isSuccess && <p role="status" className="mt-3 text-sm text-primary">Member registered.</p>}
  </>;
}