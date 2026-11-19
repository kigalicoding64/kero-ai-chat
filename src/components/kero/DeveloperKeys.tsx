import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createDeveloperKey, listDeveloperKeys, revokeDeveloperKey } from "@/lib/developer-keys.functions";

export function DeveloperKeys() {
  const list = useServerFn(listDeveloperKeys);
  const keys = useQuery({ queryKey: ["developer-keys"], queryFn: () => list() });
  const create = useMutation({ mutationFn: useServerFn(createDeveloperKey), onSuccess: () => keys.refetch() });
  const revoke = useMutation({ mutationFn: useServerFn(revokeDeveloperKey), onSuccess: () => keys.refetch() });
  const [name, setName] = useState("");
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return (
    <section className="mt-8 rounded-xl border border-border bg-card p-5">
      <h2 className="font-display text-lg font-semibold">WhatsApp verification API</h2>
      <p className="mt-1 text-sm text-muted-foreground">Give developers a key so their apps can verify phone numbers through Kero's WhatsApp.</p>
      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) create.mutate({ data: { name } }); }}>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Key name, e.g. Egreed Pay" aria-label="Key name" />
        <Button type="submit" disabled={create.isPending}>{create.isPending ? "Creating…" : "Create key"}</Button>
      </form>
      {create.isError && <p className="mt-2 text-sm text-destructive">{create.error.message}</p>}
      {create.data && (
        <div className="mt-3 rounded-lg border border-primary/40 bg-primary/10 p-3 text-sm">
          <p className="font-medium">Copy this key now — it won't be shown again:</p>
          <code className="mt-1 block break-all">{create.data.key}</code>
        </div>
      )}
      <ul className="mt-4 space-y-2 text-sm">
        {(keys.data ?? []).map((k) => (
          <li key={k.id} className="flex items-center justify-between rounded-lg border border-border p-3">
            <span>{k.name} · <code>{k.key_prefix}…</code> · {k.is_active ? "active" : "revoked"}</span>
            {k.is_active && <Button size="sm" variant="outline" onClick={() => revoke.mutate({ data: { id: k.id } })}>Revoke</Button>}
          </li>
        ))}
      </ul>
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer font-medium">How developers use it</summary>
        <pre className="mt-2 overflow-x-auto rounded-lg bg-muted p-3 text-xs">{`POST ${origin}/api/public/v1/verify/create
Authorization: Bearer kero_live_...
{ "app_name": "MyApp" }
→ { "token": "KR-AB12CD", "verification_url": "https://wa.me/250794433166?text=VERIFY%20KR-AB12CD" }

Show the link as a "Verify with WhatsApp" button. Then poll:
GET ${origin}/api/public/v1/verify/status?token=KR-AB12CD
→ { "status": "verified", "phone": "+2507..." }`}</pre>
      </details>
    </section>
  );
}
