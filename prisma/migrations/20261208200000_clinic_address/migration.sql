-- Owner, Dec 8 2026: the clinic address was wrong. Fix a saved copy of the old default and the "where are you" script.
UPDATE "Setting" SET "value" = '1101 Centuria Medical Makati, Salamanca St. corner Kalayaan Ave., Poblacion Makati'
WHERE "key" = 'clinicAddress' AND "value" = 'Centuria Medical Makati, Kalayaan Ave cor. Salamanca St, Makati City';

UPDATE "Script" SET "body" = REPLACE("body",
  'Nasa Centuria Medical Makati po kami, Kalayaan Ave. cor. Salamanca St., Makati City, [Room/Unit].',
  'Nasa 1101 Centuria Medical Makati po kami, Salamanca St. corner Kalayaan Ave., Poblacion Makati.')
WHERE "body" LIKE '%Kalayaan Ave. cor. Salamanca St., Makati City, [Room/Unit]%';
