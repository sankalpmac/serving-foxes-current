ALTER TABLE public.daily_member_points ADD COLUMN unicorn_notes text[] NOT NULL DEFAULT ARRAY['','','']::text[], ADD COLUMN popcorn_notes text[] NOT NULL DEFAULT ARRAY['','','']::text[];
UPDATE public.daily_member_points SET unicorn_notes=ARRAY[note,'',''] WHERE note<>'';
ALTER TABLE public.daily_member_points ADD CONSTRAINT three_unicorn_notes CHECK (cardinality(unicorn_notes)=3 AND array_position(unicorn_notes,NULL) IS NULL), ADD CONSTRAINT three_popcorn_notes CHECK (cardinality(popcorn_notes)=3 AND array_position(popcorn_notes,NULL) IS NULL);
COMMENT ON COLUMN public.daily_member_points.note IS 'DEPRECATED: replaced by unicorn_notes and popcorn_notes; old notes preserved in the first Unicorn note.';
CREATE OR REPLACE FUNCTION public.validate_daily_member_points() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ DECLARE n text; BEGIN
 IF NEW.day > (now() AT TIME ZONE 'Europe/London')::date THEN RAISE EXCEPTION 'Future points are not available'; END IF;
 FOREACH n IN ARRAY NEW.unicorn_notes || NEW.popcorn_notes LOOP IF char_length(n)>280 THEN RAISE EXCEPTION 'Each note must be 280 characters or fewer'; END IF; END LOOP;
 NEW.updated_at := now(); RETURN NEW;
END $$;