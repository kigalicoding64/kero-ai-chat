CREATE OR REPLACE FUNCTION public.record_executive_delivery(_provider_id text, _status text, _timestamp timestamptz DEFAULT NULL, _error text DEFAULT NULL) RETURNS void LANGUAGE sql SET search_path = public AS $$
UPDATE public.kero_executive_actions SET
 delivery_status = CASE WHEN coalesce(array_position(ARRAY['accepted','sent','delivered','read','failed'], _status), 0) > coalesce(array_position(ARRAY['accepted','sent','delivered','read','failed'], delivery_status), 0) THEN _status ELSE delivery_status END,
 delivery_times = CASE WHEN _timestamp IS NOT NULL AND NOT (delivery_times ? _status) THEN delivery_times || jsonb_build_object(_status, _timestamp) ELSE delivery_times END,
 error = CASE WHEN _status = 'failed' THEN coalesce(nullif(_error, ''), error) ELSE error END
WHERE provider_id = _provider_id AND _status IN ('sent','delivered','read','failed');
$$;
REVOKE ALL ON FUNCTION public.record_executive_delivery(text,text,timestamptz,text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_executive_delivery(text,text,timestamptz,text) TO service_role;