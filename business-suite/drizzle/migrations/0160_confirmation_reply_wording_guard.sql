CREATE OR REPLACE FUNCTION public.achievement_confirmation_text(p_body text) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE body text:=lower(coalesce(p_body,''));
BEGIN
 body:=split_part(body,E'\n>',1);
 body:=regexp_replace(body,E'\non [^\n]+wrote:.*$','','is');
 body:=split_part(body,E'\n-----original message-----',1);
 body:=btrim(regexp_replace(body,'<[^>]*>',' ','g'));
 IF body='' OR body ~ '\m(no|not|never|stop|unsubscribe|cancel|decline|declined|cannot|cant)\M' OR body LIKE '%don''t%' OR body LIKE '%do not%' OR body LIKE '%?%' OR body ~ '^please confirm\M' THEN RETURN false; END IF;
 RETURN body ~ '^\s*(yes[ ,.!]*)?(i |we )?(confirm|confirmed)\M' OR body ~ '^\s*(yes[ ,.!]*)?(please )?(go ahead|proceed|start (my |our |the )?application|agree to proceed)\M' OR body ~ '\m(i|we) (confirm|agree|consent|authorise|authorize) (to |that |you |the |my |our )';
END $$;