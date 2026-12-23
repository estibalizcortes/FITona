DO $fitona$
DECLARE v text;
BEGIN
  SELECT max(version) INTO v FROM flyway_schema_history WHERE success;
  IF v = '026' THEN RETURN; END IF;
  IF v IS DISTINCT FROM '025' THEN
    RAISE EXCEPTION 'No se ha cambiado nada: Neon está en la versión % y hace falta la 025', v;
  END IF;
  -- V026 · Lectura de fotos: permisos por categoría y métricas de las capturas deportivas.
  ALTER TABLE USER_CONSENTS DROP CONSTRAINT CK_USER_CONSENTS_CODE;
  ALTER TABLE USER_CONSENTS ADD CONSTRAINT CK_USER_CONSENTS_CODE CHECK (CONSENT_CODE IN
      ('HEALTH_DATA_PROCESSING','AI_PROCESSING','AI_SHARE_DIARY','AI_SHARE_PANTRY','AI_SHARE_PREFERENCES',
       'AI_SHARE_ACTIVITY','AI_SHARE_PHOTOS','AI_SHARE_HEALTH','AI_SHARE_MONEY','AI_SHARE_WORK','AI_SHARE_CARE',
       'PRODUCT_ANALYTICS','SHARE_PRICES_COMMUNITY','MARKETING_EMAIL'));
  ALTER TABLE SPORT_SESSIONS ADD COLUMN MAX_HR SMALLINT, ADD COLUMN KCAL INTEGER, ADD COLUMN ELEVATION_M INTEGER;
  ALTER TABLE SPORT_SESSIONS ADD CONSTRAINT CK_SPORT_SESSIONS_EXTRA CHECK ((MAX_HR IS NULL OR MAX_HR BETWEEN 30 AND 250)
      AND (KCAL IS NULL OR KCAL BETWEEN 1 AND 20000) AND (ELEVATION_M IS NULL OR ELEVATION_M BETWEEN 0 AND 15000));
  COMMENT ON COLUMN SPORT_SESSIONS.MAX_HR IS 'Frecuencia cardiaca máxima (lpm). NULL: desconocida.';
  COMMENT ON COLUMN SPORT_SESSIONS.KCAL IS 'Calorías que indica el reloj o la aplicación; FITona no las calcula ni las compensa con la comida. NULL: desconocidas.';
  COMMENT ON COLUMN SPORT_SESSIONS.ELEVATION_M IS 'Desnivel positivo acumulado en metros. NULL: desconocido.';
  INSERT INTO flyway_schema_history (installed_rank, version, description, type, script, checksum, installed_by, execution_time, success)
  SELECT max(installed_rank) + 1, '026', 'photo reading', 'SQL', 'V026__photo_reading.sql', -2142403141, current_user, 0, true FROM flyway_schema_history;
END $fitona$;

SELECT max(version) AS version_neon FROM flyway_schema_history WHERE success;
