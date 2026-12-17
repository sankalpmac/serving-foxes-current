DROP TRIGGER IF EXISTS follow_up_lemlist_inbound ON public.lemlist_replies;
CREATE TRIGGER follow_up_lemlist_inbound BEFORE INSERT ON public.lemlist_replies FOR EACH ROW WHEN (NEW.classification IS DISTINCT FROM 'negative' AND NEW.classification IS DISTINCT FROM 'ignore') EXECUTE FUNCTION public.follow_up_source_defaults();
DROP TRIGGER IF EXISTS follow_up_lemlist_reply ON public.lemlist_replies;
CREATE TRIGGER follow_up_lemlist_reply AFTER INSERT ON public.lemlist_replies FOR EACH ROW WHEN (NEW.classification IS DISTINCT FROM 'negative') EXECUTE FUNCTION public.follow_up_stop_trigger();
DROP TRIGGER IF EXISTS lemlist_detect_opt_out ON public.lemlist_replies;
CREATE TRIGGER lemlist_detect_opt_out AFTER INSERT ON public.lemlist_replies FOR EACH ROW WHEN (NEW.classification IS DISTINCT FROM 'negative') EXECUTE FUNCTION public.detect_recorded_opt_out();