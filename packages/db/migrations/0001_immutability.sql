-- Signed records and submitted versions are append-only. Status lives in
-- separate columns of other tables, so no UPDATE is ever needed here.
CREATE OR REPLACE FUNCTION unveil_forbid_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% rows are immutable', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER statements_immutable BEFORE UPDATE OR DELETE ON statements FOR EACH ROW EXECUTE FUNCTION unveil_forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER versions_immutable BEFORE UPDATE OR DELETE ON versions FOR EACH ROW EXECUTE FUNCTION unveil_forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER feedback_immutable BEFORE UPDATE OR DELETE ON feedback FOR EACH ROW EXECUTE FUNCTION unveil_forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER events_immutable BEFORE UPDATE OR DELETE ON events FOR EACH ROW EXECUTE FUNCTION unveil_forbid_mutation();
--> statement-breakpoint
CREATE TRIGGER policies_immutable BEFORE UPDATE OR DELETE ON office_policies FOR EACH ROW EXECUTE FUNCTION unveil_forbid_mutation();
