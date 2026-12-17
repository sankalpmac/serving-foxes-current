DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef('public.parser_claim_batch(uuid)'::regprocedure) INTO d;
 IF position('LIMIT 25 FOR UPDATE' in d)=0 THEN RAISE EXCEPTION 'Unexpected parser claim definition'; END IF;
 d:=replace(d,'LIMIT 25 FOR UPDATE','LIMIT 10 FOR UPDATE'); EXECUTE d;
END $$;