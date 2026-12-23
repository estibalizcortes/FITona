-- V025 · Viajes: provincia o municipio de España, fecha de vuelta y descripción más larga.
ALTER TABLE TRAVEL_VISITS ADD (PLACE VARCHAR2(5 CHAR), END_DATE DATE);
ALTER TABLE TRAVEL_VISITS MODIFY (NOTE VARCHAR2(2000 CHAR));
ALTER TABLE TRAVEL_VISITS ADD CONSTRAINT CK_TRAVEL_VISITS_DATES CHECK (END_DATE IS NULL OR END_DATE >= VISIT_DATE);
COMMENT ON COLUMN TRAVEL_VISITS.PLACE IS 'Solo España: código INE de provincia (2 cifras) o de municipio (5). NULL: sin indicar.';
COMMENT ON COLUMN TRAVEL_VISITS.END_DATE IS 'Último día del viaje. NULL: un solo día o no se recuerda.';
