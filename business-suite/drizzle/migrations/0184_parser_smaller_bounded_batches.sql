DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef('public.parser_claim_batch(uuid)'::regprocedure) INTO d;
 IF position('>=6' in d)=0 OR position('LIMIT 50 FOR UPDATE' in d)=0 THEN RAISE EXCEPTION 'Unexpected parser claim definition'; END IF;
 d:=replace(replace(d,'>=6','>=2'),'LIMIT 50 FOR UPDATE','LIMIT 25 FOR UPDATE'); EXECUTE d;
END $$;