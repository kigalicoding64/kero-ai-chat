import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const Body = z.object({
  app_name: z.string().trim().min(1).max(60),
  metadata: z.record(z.string(), z.unknown()).optional(),
  expires_in_seconds: z.number().int().min(60).max(3600).optional(),
});

export const Route = createFileRoute("/api/public/v1/verify/create")({
  server: {
    handlers: {
      OPTIONS: async () => {
        const { CORS } = await import("@/lib/verify/verify.server");
        return new Response(null, { status: 204, headers: CORS });
      },
      POST: async ({ request }) => {
        const v = await import("@/lib/verify/verify.server");
        const dev = await v.authenticateDeveloper(request);
        if (!dev) return v.json({ error: "invalid or missing API key" }, 401);
        let body: z.infer<typeof Body>;
        try {
          body = Body.parse(await request.json());
        } catch {
          return v.json({ error: "app_name is required (1–60 characters)" }, 400);
        }
        const meta = JSON.stringify(body.metadata ?? {});
        if (meta.length > 2000) return v.json({ error: "metadata too large" }, 400);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const expiresAt = new Date(Date.now() + (body.expires_in_seconds ?? 600) * 1000).toISOString();
        for (let attempt = 0; attempt < 3; attempt++) {
          const token = v.newToken();
          const { error } = await supabaseAdmin.from("kero_verifications").insert({
            developer_key_id: dev.id,
            token,
            app_name: body.app_name,
            metadata: JSON.parse(meta),
            expires_at: expiresAt,
          });
          if (!error) {
            return v.json({ token, status: "pending", verification_url: v.verifyLink(token), whatsapp_text: `VERIFY ${token}`, expires_at: expiresAt }, 201);
          }
          if (error.code !== "23505") return v.json({ error: "could not create verification" }, 500);
        }
        return v.json({ error: "could not create verification" }, 500);
      },
    },
  },
});
