import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/v1/verify/status")({
  server: {
    handlers: {
      OPTIONS: async () => {
        const { CORS } = await import("@/lib/verify/verify.server");
        return new Response(null, { status: 204, headers: CORS });
      },
      GET: async ({ request }) => {
        const v = await import("@/lib/verify/verify.server");
        const dev = await v.authenticateDeveloper(request);
        if (!dev) return v.json({ error: "invalid or missing API key" }, 401);
        const token = (new URL(request.url).searchParams.get("token") ?? "").trim().toUpperCase();
        if (!/^KR-[A-Z0-9]{6}$/.test(token)) return v.json({ error: "token is required" }, 400);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data } = await supabaseAdmin
          .from("kero_verifications")
          .select("token, status, phone, verified_at, expires_at, metadata, app_name")
          .eq("token", token)
          .eq("developer_key_id", dev.id)
          .maybeSingle();
        if (!data) return v.json({ error: "not found" }, 404);
        const expired = data.status === "pending" && new Date(data.expires_at).getTime() < Date.now();
        return v.json({ ...data, status: expired ? "expired" : data.status, phone: data.status === "verified" ? data.phone : null });
      },
    },
  },
});
