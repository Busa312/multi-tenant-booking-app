-- R280: the minimum notice can now be up to two weeks.
ALTER TABLE "tenant" DROP CONSTRAINT "tenant_min_booking_notice_range";
ALTER TABLE "tenant" ADD CONSTRAINT "tenant_min_booking_notice_range"
    CHECK ("min_booking_notice_minutes" BETWEEN 0 AND 20160);

-- R220/R300: what a new business starts with. Only the defaults change:
-- businesses that already exist keep the rules they have.
ALTER TABLE "tenant" ALTER COLUMN "max_visit_gap_minutes" SET DEFAULT 30;
ALTER TABLE "tenant" ALTER COLUMN "change_cutoff_hours" SET DEFAULT 48;

-- R700: which translations a machine wrote and nobody has edited since, e.g.
-- {"name": ["ka"]}. Null = none: everything translated so far was typed by hand.
ALTER TABLE "service" ADD COLUMN "auto_translated" JSONB;
ALTER TABLE "service_category" ADD COLUMN "auto_translated" JSONB;
ALTER TABLE "location" ADD COLUMN "auto_translated" JSONB;
ALTER TABLE "professional" ADD COLUMN "auto_translated" JSONB;
