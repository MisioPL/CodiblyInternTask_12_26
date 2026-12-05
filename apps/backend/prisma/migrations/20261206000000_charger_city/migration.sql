-- A charging plan may move between chargers only inside one city, so every charger needs one.
-- Existing chargers are matched by the prefix of their code; anything else falls back to its location.

ALTER TABLE "chargers" ADD COLUMN "city" TEXT;

UPDATE "chargers"
SET "city" = CASE split_part("code", '-', 1)
  WHEN 'KRK' THEN 'Kraków'
  WHEN 'WAW' THEN 'Warszawa'
  ELSE "location"
END;

ALTER TABLE "chargers" ALTER COLUMN "city" SET NOT NULL;
