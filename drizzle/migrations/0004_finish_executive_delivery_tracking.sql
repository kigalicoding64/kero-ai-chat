REVOKE ALL ON public.kero_executives, public.kero_executive_actions FROM anon, authenticated;
GRANT SELECT ON public.kero_executives, public.kero_executive_actions TO authenticated;
GRANT ALL ON public.kero_executives, public.kero_executive_actions TO service_role;
ALTER TABLE public.kero_executive_actions ADD COLUMN delivery_status text NOT NULL DEFAULT 'accepted', ADD COLUMN delivery_times jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.whatsapp_webhook_events ADD COLUMN next_attempt_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX whatsapp_pending_retry_idx ON public.whatsapp_webhook_events(next_attempt_at) WHERE processed_at IS NULL;
CREATE OR REPLACE FUNCTION public.record_executive_delivery(_provider_id text, _status text, _timestamp timestamptz, _error text) RETURNS void LANGUAGE sql SET search_path = public AS $$
UPDATE public.kero_executive_actions SET
 delivery_status = CASE WHEN coalesce(array_position(ARRAY['accepted','sent','delivered','read','failed'], _status), 0) > coalesce(array_position(ARRAY['accepted','sent','delivered','read','failed'], delivery_status), 0) THEN _status ELSE delivery_status END,
 delivery_times = CASE WHEN _timestamp IS NOT NULL AND NOT (delivery_times ? _status) THEN delivery_times || jsonb_build_object(_status, _timestamp) ELSE delivery_times END,
 error = CASE WHEN _status = 'failed' THEN coalesce(_error, error) ELSE error END
WHERE provider_id = _provider_id AND _status IN ('sent','delivered','read','failed');
$$;
REVOKE ALL ON FUNCTION public.record_executive_delivery(text,text,timestamptz,text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_executive_delivery(text,text,timestamptz,text) TO service_role;