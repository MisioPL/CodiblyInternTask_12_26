-- The energy data is for Great Britain, so the sample chargers move from Poland to the UK.
-- The four existing chargers are renamed in place (reservations point at their ids and stay valid);
-- the remaining ones (LON-03, LON-04, MAN-03, MAN-04 and Edinburgh) are created by the seed.
-- On a database without them (a fresh one) these statements change nothing.

UPDATE "chargers" SET "code" = 'LON-01', "name" = 'Charger 1', "city" = 'London',
  "location" = 'London, King''s Cross' WHERE "code" = 'KRK-01';
UPDATE "chargers" SET "code" = 'LON-02', "name" = 'Charger 2', "city" = 'London',
  "location" = 'London, King''s Cross' WHERE "code" = 'KRK-02';
UPDATE "chargers" SET "code" = 'MAN-01', "name" = 'Charger 1', "city" = 'Manchester',
  "location" = 'Manchester, Piccadilly' WHERE "code" = 'WAW-01';
UPDATE "chargers" SET "code" = 'MAN-02', "name" = 'Charger 2', "city" = 'Manchester',
  "location" = 'Manchester, Piccadilly' WHERE "code" = 'WAW-02';
