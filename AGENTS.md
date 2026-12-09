<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep official customer support tone and illustrative exchanges in a shared server-only AI guidance module used by the web and WhatsApp prompts, so channels stay consistent without exposing hidden instructions.
- Resolve the global AI provider on the server for web chat, WhatsApp, diagnostics, and health checks; normalize provider streams to the existing chat SSE format to preserve the UI.
- Store administrator-entered provider keys as AES-GCM ciphertext in a service-role-only settings table using a dedicated environment encryption secret; validate admin roles and a real completion before saving or activating, and never return stored keys.
- Keep public live lookups in the shared server-only web context module with a single abort deadline and dated sources; private hotel results come only from the authenticated WhatsApp relay, which honors the configured primary URL and retains Vercel fallback.
- WhatsApp team requests (CEO/admin messages, meetings, quotes) use a [[NOTIFY_TEAM: ...]] tag stripped in reply.server.ts and forwarded to the CEO number; keeps actions inside the existing reply path without new tables.
- Authorize executive WhatsApp commands against the protected executive registry only after webhook verification; persist action claims and forwarded lead references to prevent duplicate client sends and resolve quoted replies.
- Keep executive operational updates separate from commercial-feed pricing and payment data; scheduled tasks are stored plans until a durable reminder sender is configured.
- Persist public WhatsApp guests in the existing support-owner conversation tables, isolated by sender; reuse RLS and never auto-register guests or infer roles from memory.
- Centralize automatic voice-language eligibility in voice-policy.ts and enforce it before delivery and synthesis; uncertain detection falls back to text without translating the answer.
- Restrict authenticated model-catalog reads to active rows through database policies; inactive catalog entries are internal configuration, not selectable models.
- Company access uses separate protected membership roles and private credential/session records; only verified WhatsApp senders reach its service-only login function, and company roles never grant global Egreed executive privileges.
- Company PINs are hashed inside administrator-authorized database functions and redacted from the durable webhook inbox; login transitions and reply reservations are atomic, with ambiguous sends retained for review instead of blindly retried.
