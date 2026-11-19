import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function assertAdmin(context: { supabase: any; userId: string }) {
  const { data, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (error || !data) throw new Error("Only administrators can manage developer keys.");
}

export const listDeveloperKeys = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await assertAdmin(context);
  const { data, error } = await context.supabase
    .from("kero_developer_keys")
    .select("id, name, key_prefix, is_active, last_used_at, created_at")
    .order("created_at", { ascending: false });
  if (error) throw new Error("Could not load developer keys.");
  return data ?? [];
});

export const createDeveloperKey = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ name: z.string().trim().min(1).max(60) }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { newApiKey, sha256 } = await import("@/lib/verify/verify.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const key = newApiKey();
    const { error } = await supabaseAdmin.from("kero_developer_keys").insert({
      user_id: context.userId, name: data.name, key_prefix: key.slice(0, 16), key_hash: await sha256(key),
    });
    if (error) throw new Error("Could not create the key.");
    return { key };
  });

export const revokeDeveloperKey = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { error } = await context.supabase.from("kero_developer_keys").update({ is_active: false }).eq("id", data.id);
    if (error) throw new Error("Could not revoke the key.");
    return { ok: true };
  });
