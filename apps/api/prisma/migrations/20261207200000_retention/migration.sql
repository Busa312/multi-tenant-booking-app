-- R680: two years after a booking starts, the customer's details are removed
-- from it (name, phone, email, address, notes); the booking itself — date,
-- services, price, status — stays for the business's statistics.
ALTER TABLE "appointment" ADD COLUMN "anonymized_at" TIMESTAMPTZ;

-- What the daily retention pass looks for: old bookings still holding details.
CREATE INDEX "appointment_not_anonymized_idx" ON "appointment"("tenant_id", "start_at")
    WHERE "anonymized_at" IS NULL;
