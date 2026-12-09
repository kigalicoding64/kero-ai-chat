CREATE TABLE public.company_workspaces (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, code text NOT NULL UNIQUE,
 currency text NOT NULL DEFAULT 'RWF', timezone text NOT NULL DEFAULT 'Africa/Kigali',
 is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT company_code_format CHECK (code ~ '^[A-Z0-9_-]{3,30}$')
);
GRANT SELECT, INSERT, UPDATE ON public.company_workspaces TO authenticated;
GRANT ALL ON public.company_workspaces TO service_role;
ALTER TABLE public.company_workspaces ENABLE ROW LEVEL SECURITY;
CREATE POLICY workspace_admin_read ON public.company_workspaces FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY workspace_admin_insert ON public.company_workspaces FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY workspace_admin_update ON public.company_workspaces FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));

CREATE TABLE public.company_members (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES public.company_workspaces(id),
 phone text NOT NULL, username text NOT NULL, display_name text NOT NULL,
 is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id, phone), UNIQUE(company_id, username), UNIQUE(company_id, id),
 CONSTRAINT company_member_phone CHECK (phone ~ '^[1-9][0-9]{7,14}$'),
 CONSTRAINT company_username_format CHECK (username ~ '^[a-z0-9_.-]{2,40}$')
);
GRANT SELECT ON public.company_members TO authenticated;
GRANT ALL ON public.company_members TO service_role;
ALTER TABLE public.company_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_member_admin_read ON public.company_members FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));
CREATE INDEX company_members_phone_idx ON public.company_members(phone);

CREATE TABLE public.company_member_roles (
 member_id uuid PRIMARY KEY REFERENCES public.company_members(id),
 role text NOT NULL CHECK (role IN ('ceo','operations_manager','accountant','project_manager','sales','field_staff'))
);
GRANT SELECT ON public.company_member_roles TO authenticated;
GRANT ALL ON public.company_member_roles TO service_role;
ALTER TABLE public.company_member_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_role_admin_read ON public.company_member_roles FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));

CREATE TABLE public.company_member_credentials (
 member_id uuid PRIMARY KEY REFERENCES public.company_members(id), pin_hash text NOT NULL
);
GRANT ALL ON public.company_member_credentials TO service_role;
ALTER TABLE public.company_member_credentials ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.company_whatsapp_sessions (
 phone text PRIMARY KEY, company_id uuid REFERENCES public.company_workspaces(id), member_id uuid,
 stage text NOT NULL DEFAULT 'company' CHECK (stage IN ('company','pin','authenticated')),
 expires_at timestamptz NOT NULL DEFAULT now(), failed_attempts integer NOT NULL DEFAULT 0,
 locked_until timestamptz, FOREIGN KEY(company_id,member_id) REFERENCES public.company_members(company_id,id)
);
GRANT ALL ON public.company_whatsapp_sessions TO service_role;
ALTER TABLE public.company_whatsapp_sessions ENABLE ROW LEVEL SECURITY;
CREATE INDEX company_sessions_company_idx ON public.company_whatsapp_sessions(company_id);
CREATE INDEX company_sessions_member_idx ON public.company_whatsapp_sessions(member_id);

CREATE TABLE public.company_whatsapp_replies (
 inbound_id text PRIMARY KEY, phone text NOT NULL, company_id uuid REFERENCES public.company_workspaces(id),
 reply text NOT NULL, state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','sending','accepted','failed','uncertain')),
 provider_id text UNIQUE, delivery_status text NOT NULL DEFAULT 'accepted', delivery_times jsonb NOT NULL DEFAULT '{}',
 error text, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.company_whatsapp_replies TO authenticated;
GRANT ALL ON public.company_whatsapp_replies TO service_role;
ALTER TABLE public.company_whatsapp_replies ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_reply_admin_read ON public.company_whatsapp_replies FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));
CREATE INDEX company_reply_company_idx ON public.company_whatsapp_replies(company_id,created_at DESC);
CREATE INDEX company_reply_phone_idx ON public.company_whatsapp_replies(phone,created_at DESC);

CREATE FUNCTION public.provision_company_member(_company_id uuid, _phone text, _username text, _display_name text, _role text, _pin text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE result_id uuid;
BEGIN
 IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Administrator access required'; END IF;
 IF _pin !~ '^[0-9]{6}$' THEN RAISE EXCEPTION 'Use a six-digit company access PIN'; END IF;
 INSERT INTO public.company_members(company_id,phone,username,display_name)
 VALUES (_company_id,_phone,lower(_username),_display_name) RETURNING id INTO result_id;
 INSERT INTO public.company_member_roles(member_id,role) VALUES(result_id,_role);
 INSERT INTO public.company_member_credentials(member_id,pin_hash) VALUES(result_id,extensions.crypt(_pin,extensions.gen_salt('bf',10)));
 RETURN result_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.provision_company_member(uuid,text,text,text,text,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.provision_company_member(uuid,text,text,text,text,text) TO authenticated;

CREATE FUNCTION public.change_company_member_access(_member_id uuid, _is_active boolean, _pin text DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Administrator access required'; END IF;
 IF _pin <> '' AND _pin !~ '^[0-9]{6}$' THEN RAISE EXCEPTION 'Use a six-digit company access PIN'; END IF;
 UPDATE public.company_members SET is_active=_is_active WHERE id=_member_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Member not found'; END IF;
 IF _pin <> '' THEN UPDATE public.company_member_credentials SET pin_hash=extensions.crypt(_pin,extensions.gen_salt('bf',10)) WHERE member_id=_member_id; END IF;
 DELETE FROM public.company_whatsapp_sessions WHERE member_id=_member_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.change_company_member_access(uuid,boolean,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.change_company_member_access(uuid,boolean,text) TO authenticated;

CREATE FUNCTION public.revoke_company_sessions() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN DELETE FROM public.company_whatsapp_sessions WHERE company_id=NEW.id; END IF;
 RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.revoke_company_sessions() FROM public,anon,authenticated;
CREATE TRIGGER revoke_company_access AFTER UPDATE ON public.company_workspaces FOR EACH ROW EXECUTE FUNCTION public.revoke_company_sessions();

CREATE FUNCTION public.company_whatsapp_step(_phone text, _text text, _inbound_id text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=public AS $$
DECLARE s public.company_whatsapp_sessions%ROWTYPE; m public.company_members%ROWTYPE; c public.company_workspaces%ROWTYPE;
 work public.company_whatsapp_replies%ROWTYPE; response text; n integer; role_name text; entered_pin text;
BEGIN
 -- A per-sender transaction lock serializes login attempts and duplicate delivery retries.
 PERFORM pg_advisory_xact_lock(hashtextextended(_phone,0));
 SELECT * INTO work FROM public.company_whatsapp_replies WHERE inbound_id=_inbound_id;
 IF FOUND THEN
   IF work.phone <> _phone THEN RAISE EXCEPTION 'Sender mismatch'; END IF;
   RETURN jsonb_build_object('handled',true,'reply',work.reply,'state',work.state);
 END IF;
 SELECT * INTO s FROM public.company_whatsapp_sessions WHERE phone=_phone FOR UPDATE;
 SELECT count(*) INTO n FROM public.company_members cm JOIN public.company_workspaces cw ON cw.id=cm.company_id WHERE cm.phone=_phone AND cm.is_active AND cw.is_active;
 IF n=0 THEN
   DELETE FROM public.company_whatsapp_sessions WHERE phone=_phone;
   IF _text ~* '^(PIN[ :]+[0-9]{4,8}|[0-9]{6}|PIN \[redacted\])$' THEN response := 'Company access is unavailable. Ask your company administrator to register your WhatsApp number. Never send payment PINs or one-time codes.';
   ELSE RETURN jsonb_build_object('handled',false); END IF;
 ELSIF s.locked_until > now() THEN
   response := 'Company login is temporarily locked. Try again in 15 minutes or contact your company administrator.';
 ELSIF upper(trim(_text)) IN ('LOGOUT','COMPANY LOGOUT') THEN
   DELETE FROM public.company_whatsapp_sessions WHERE phone=_phone;
   response := 'You are logged out of your company workspace.';
 ELSIF upper(trim(_text)) IN ('LOGIN','COMPANY LOGIN') THEN
   IF n=1 THEN
     SELECT cm.* INTO m FROM public.company_members cm JOIN public.company_workspaces cw ON cw.id=cm.company_id WHERE cm.phone=_phone AND cm.is_active AND cw.is_active LIMIT 1;
     SELECT * INTO c FROM public.company_workspaces WHERE id=m.company_id;
     INSERT INTO public.company_whatsapp_sessions(phone,company_id,member_id,stage,expires_at) VALUES(_phone,c.id,m.id,'pin',now()+interval '10 minutes')
       ON CONFLICT(phone) DO UPDATE SET company_id=excluded.company_id,member_id=excluded.member_id,stage='pin',expires_at=excluded.expires_at;
     response := c.name || ': enter your six-digit company access PIN as PIN 123456. This is not your payment or mobile-money PIN.';
   ELSE
     INSERT INTO public.company_whatsapp_sessions(phone,stage,expires_at) VALUES(_phone,'company',now()+interval '10 minutes')
       ON CONFLICT(phone) DO UPDATE SET company_id=null,member_id=null,stage='company',expires_at=excluded.expires_at;
     response := 'Enter your company code to choose a workspace.';
   END IF;
 ELSIF s.phone IS NULL THEN
   IF _text ~* '^(PIN[ :]+[0-9]{4,8}|[0-9]{6}|PIN \[redacted\])$' THEN response := 'Send COMPANY LOGIN first. Use only your company access PIN, never a payment PIN.';
   ELSE RETURN jsonb_build_object('handled',false); END IF;
 ELSIF s.expires_at <= now() THEN
   -- Keep failure counters so expiry or a fresh LOGIN cannot bypass lockout.
   response := 'Your company session expired. Send COMPANY LOGIN to sign in again.';
 ELSIF s.stage='company' THEN
   SELECT cm.* INTO m FROM public.company_members cm JOIN public.company_workspaces cw ON cw.id=cm.company_id WHERE cm.phone=_phone AND cm.is_active AND cw.is_active AND cw.code=upper(trim(_text)) LIMIT 1;
   IF m.id IS NULL THEN response := 'That workspace is unavailable for your number. Check the company code with your administrator.';
   ELSE
     SELECT * INTO c FROM public.company_workspaces WHERE id=m.company_id;
     UPDATE public.company_whatsapp_sessions SET company_id=c.id,member_id=m.id,stage='pin',expires_at=now()+interval '10 minutes' WHERE phone=_phone;
     response := c.name || ': enter your six-digit company access PIN as PIN 123456. Never send a payment PIN.';
   END IF;
 ELSIF s.stage='pin' THEN
   SELECT * INTO m FROM public.company_members WHERE id=s.member_id AND company_id=s.company_id AND phone=_phone AND is_active;
   SELECT * INTO c FROM public.company_workspaces WHERE id=s.company_id AND is_active;
   entered_pin := regexp_replace(trim(_text),'^PIN[ :]+','','i');
   IF m.id IS NULL OR c.id IS NULL THEN response := 'Company access is unavailable. Contact your administrator.';
   ELSIF entered_pin ~ '^[0-9]{6}$' THEN
     IF EXISTS(SELECT 1 FROM public.company_member_credentials WHERE member_id=m.id AND pin_hash=extensions.crypt(entered_pin,pin_hash)) THEN
       UPDATE public.company_whatsapp_sessions SET stage='authenticated',expires_at=now()+interval '12 hours',failed_attempts=0,locked_until=null WHERE phone=_phone;
       SELECT role INTO role_name FROM public.company_member_roles WHERE member_id=m.id;
       response := 'Welcome, ' || m.display_name || '. Connected to ' || c.name || ' as ' || replace(role_name,'_',' ') || '. Company setup and login are active. Operational logging and automatic reports are not enabled yet. Send ACCOUNT for access details or LOGOUT to leave.';
     ELSE
       UPDATE public.company_whatsapp_sessions SET failed_attempts=CASE WHEN locked_until IS NOT NULL AND locked_until<=now() THEN 1 ELSE failed_attempts+1 END,
         locked_until=CASE WHEN (CASE WHEN locked_until IS NOT NULL AND locked_until<=now() THEN 1 ELSE failed_attempts+1 END)>=5 THEN now()+interval '15 minutes' ELSE null END WHERE phone=_phone RETURNING * INTO s;
       response := CASE WHEN s.locked_until>now() THEN 'Company login locked after five incorrect attempts. Try again in 15 minutes or contact your administrator.' ELSE 'Incorrect company access PIN. Please try again.' END;
     END IF;
   ELSE response := 'Enter only your six-digit company access PIN using PIN followed by the digits. Never send your payment PIN.'; END IF;
 ELSE
   SELECT * INTO m FROM public.company_members WHERE id=s.member_id AND company_id=s.company_id AND phone=_phone AND is_active;
   SELECT * INTO c FROM public.company_workspaces WHERE id=s.company_id AND is_active;
   SELECT role INTO role_name FROM public.company_member_roles WHERE member_id=m.id;
   IF m.id IS NULL OR c.id IS NULL OR role_name IS NULL THEN
     DELETE FROM public.company_whatsapp_sessions WHERE phone=_phone;
     response := 'Company access was removed. Contact your administrator.';
   ELSIF upper(trim(_text)) IN ('ACCOUNT','HELP','COMPANY') THEN
     response := c.name || ' — ' || m.display_name || ' (' || m.username || '), ' || replace(role_name,'_',' ') || '. Currency: ' || c.currency || '. Timezone: ' || c.timezone || '. Send LOGOUT to leave. Operations and scheduled reports are not enabled yet.';
   ELSE response := 'You are in ' || c.name || '. Company logging and reports are not enabled yet, so I have not recorded this as an operational update. Send ACCOUNT or LOGOUT.'; END IF;
 END IF;
 INSERT INTO public.company_whatsapp_replies(inbound_id,phone,company_id,reply) VALUES(_inbound_id,_phone,coalesce(c.id,s.company_id),response);
 RETURN jsonb_build_object('handled',true,'reply',response,'state','pending');
END $$;
REVOKE EXECUTE ON FUNCTION public.company_whatsapp_step(text,text,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.company_whatsapp_step(text,text,text) TO service_role;

CREATE FUNCTION public.record_company_delivery(_provider_id text,_status text,_timestamp timestamptz DEFAULT NULL,_error text DEFAULT '')
RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF _status NOT IN ('sent','delivered','read','failed') THEN RETURN; END IF;
 UPDATE public.company_whatsapp_replies SET
 delivery_times=CASE WHEN _timestamp IS NOT NULL AND NOT delivery_times ? _status THEN delivery_times || jsonb_build_object(_status,_timestamp) ELSE delivery_times END,
 delivery_status=CASE WHEN array_position(ARRAY['accepted','sent','delivered','read','failed'],_status)>=array_position(ARRAY['accepted','sent','delivered','read','failed'],delivery_status) THEN _status ELSE delivery_status END,
 error=CASE WHEN _status='failed' THEN _error ELSE error END
 WHERE provider_id=_provider_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.record_company_delivery(text,text,timestamptz,text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_company_delivery(text,text,timestamptz,text) TO service_role;