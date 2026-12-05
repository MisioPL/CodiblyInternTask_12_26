-- Reservations may now start on the half hour as well as on the full hour. The length stays a
-- whole number of hours (1-6 h, still enforced by "reservations_duration").
--
-- Every existing row starts on a full hour and lasts whole hours, so it satisfies the new rules.

ALTER TABLE "reservations" DROP CONSTRAINT "reservations_whole_hours";

-- Epoch seconds keep both checks independent of the session time zone.
ALTER TABLE "reservations"
  ADD CONSTRAINT "reservations_start_on_half_hour" CHECK (
    EXTRACT(EPOCH FROM "starts_at") % 1800 = 0
  ),
  ADD CONSTRAINT "reservations_whole_hour_length" CHECK (
    EXTRACT(EPOCH FROM ("ends_at" - "starts_at")) % 3600 = 0
  );
