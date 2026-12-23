DO $fitona$
DECLARE v text;
BEGIN
  SELECT max(version) INTO v FROM flyway_schema_history WHERE success;
  IF v IS NULL OR v NOT IN ('024','025','026','027') THEN
    RAISE EXCEPTION 'No se ha cambiado nada: Neon está en la versión % y hace falta la 024 o posterior', v;
  END IF;

  -- V025 y V026: solo añade lo que falte. Si ya está todo, no toca nada.
  ALTER TABLE TRAVEL_VISITS ADD COLUMN IF NOT EXISTS PLACE VARCHAR(5), ADD COLUMN IF NOT EXISTS END_DATE DATE;
  ALTER TABLE TRAVEL_VISITS ALTER COLUMN NOTE TYPE VARCHAR(2000);
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_travel_visits_dates') THEN
    ALTER TABLE TRAVEL_VISITS ADD CONSTRAINT CK_TRAVEL_VISITS_DATES CHECK (END_DATE IS NULL OR END_DATE >= VISIT_DATE);
  END IF;
  ALTER TABLE SPORT_SESSIONS ADD COLUMN IF NOT EXISTS MAX_HR SMALLINT, ADD COLUMN IF NOT EXISTS KCAL INTEGER, ADD COLUMN IF NOT EXISTS ELEVATION_M INTEGER;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_sport_sessions_extra') THEN
    ALTER TABLE SPORT_SESSIONS ADD CONSTRAINT CK_SPORT_SESSIONS_EXTRA CHECK ((MAX_HR IS NULL OR MAX_HR BETWEEN 30 AND 250)
        AND (KCAL IS NULL OR KCAL BETWEEN 1 AND 20000) AND (ELEVATION_M IS NULL OR ELEVATION_M BETWEEN 0 AND 15000));
  END IF;
  ALTER TABLE USER_CONSENTS DROP CONSTRAINT IF EXISTS CK_USER_CONSENTS_CODE;
  ALTER TABLE USER_CONSENTS ADD CONSTRAINT CK_USER_CONSENTS_CODE CHECK (CONSENT_CODE IN
      ('HEALTH_DATA_PROCESSING','AI_PROCESSING','AI_SHARE_DIARY','AI_SHARE_PANTRY','AI_SHARE_PREFERENCES',
       'AI_SHARE_ACTIVITY','AI_SHARE_PHOTOS','AI_SHARE_HEALTH','AI_SHARE_MONEY','AI_SHARE_WORK','AI_SHARE_CARE',
       'PRODUCT_ANALYTICS','SHARE_PRICES_COMMUNITY','MARKETING_EMAIL'));

  COMMENT ON COLUMN TRAVEL_VISITS.PLACE IS 'Solo España: código INE de provincia (2 cifras) o de municipio (5). NULL: sin indicar.';
  COMMENT ON COLUMN TRAVEL_VISITS.END_DATE IS 'Último día del viaje. NULL: un solo día o no se recuerda.';
  COMMENT ON COLUMN SPORT_SESSIONS.MAX_HR IS 'Frecuencia cardiaca máxima (lpm). NULL: desconocida.';
  COMMENT ON COLUMN SPORT_SESSIONS.KCAL IS 'Calorías que indica el reloj o la aplicación; FITona no las calcula ni las compensa con la comida. NULL: desconocidas.';
  COMMENT ON COLUMN SPORT_SESSIONS.ELEVATION_M IS 'Desnivel positivo acumulado en metros. NULL: desconocido.';
  INSERT INTO flyway_schema_history (installed_rank, version, description, type, script, checksum, installed_by, execution_time, success)
  SELECT max(installed_rank) + 1, '025', 'travel places', 'SQL', 'V025__travel_places.sql', -1352144004, current_user, 0, true FROM flyway_schema_history HAVING count(*) FILTER (WHERE version = '025' AND success) = 0;
  INSERT INTO flyway_schema_history (installed_rank, version, description, type, script, checksum, installed_by, execution_time, success)
  SELECT max(installed_rank) + 1, '026', 'photo reading', 'SQL', 'V026__photo_reading.sql', -2142403141, current_user, 0, true FROM flyway_schema_history HAVING count(*) FILTER (WHERE version = '026' AND success) = 0;

  IF v = '027' THEN RETURN; END IF;

  -- V027 · Mi perfil, lista de la compra en familia, diario del ciclo, resúmenes de trabajo y dinero aparte.
  ALTER TABLE NUTRITION_GOALS ALTER COLUMN TARGET_WEIGHT_KG DROP NOT NULL;
  ALTER TABLE NUTRITION_GOALS DROP CONSTRAINT CK_NUTRITION_GOALS_SEX;
  ALTER TABLE NUTRITION_GOALS ADD CONSTRAINT CK_NUTRITION_GOALS_SEX CHECK (SEX IN ('F','M','X'));
  ALTER TABLE NUTRITION_GOALS ADD COLUMN ACTIVE_DAYS SMALLINT, ADD COLUMN DEFICIT_KCAL SMALLINT;
  ALTER TABLE NUTRITION_GOALS ADD CONSTRAINT CK_NUTRITION_GOALS_V27 CHECK ((ACTIVE_DAYS IS NULL OR ACTIVE_DAYS BETWEEN 0 AND 7)
      AND (DEFICIT_KCAL IS NULL OR DEFICIT_KCAL BETWEEN 50 AND 700));
  COMMENT ON COLUMN NUTRITION_GOALS.TARGET_WEIGHT_KG IS 'Peso al que se quiere llegar. NULL: no se busca cambiar de peso.';
  COMMENT ON COLUMN NUTRITION_GOALS.ACTIVE_DAYS IS 'Días por semana con paseo o deporte. NULL: perfil antiguo, se usa SPORT_HOURS_WEEK.';
  COMMENT ON COLUMN NUTRITION_GOALS.DEFICIT_KCAL IS 'Déficit diario elegido por la persona. NULL: el moderado automático.';

  ALTER TABLE WORK_PROJECTS ADD COLUMN SUMMARY TEXT;
  ALTER TABLE WORK_MEETINGS ADD COLUMN SUMMARY TEXT;
  COMMENT ON COLUMN WORK_PROJECTS.SUMMARY IS 'Resumen libre del proyecto.';
  COMMENT ON COLUMN WORK_MEETINGS.SUMMARY IS 'Resumen pegado por la persona (por ejemplo, de su herramienta de notas).';

  ALTER TABLE MONEY_ACCOUNTS ADD COLUMN SEPARATE SMALLINT DEFAULT 0 NOT NULL;
  ALTER TABLE MONEY_ACCOUNTS ADD CONSTRAINT CK_MONEY_ACCOUNTS_SEPARATE CHECK (SEPARATE IN (0,1));
  COMMENT ON COLUMN MONEY_ACCOUNTS.SEPARATE IS '1: dinero apartado (ahorro, sobre…), se muestra separado del día a día.';

  CREATE TABLE HEALTH_CYCLE_DAYS (
      USER_ID     BYTEA             NOT NULL,
      LOG_DATE    DATE              NOT NULL,
      FLOW        VARCHAR(8),
      NOTE        VARCHAR(500),
      CONSTRAINT PK_HEALTH_CYCLE_DAYS PRIMARY KEY (USER_ID, LOG_DATE),
      CONSTRAINT FK_HEALTH_CYCLE_DAYS_USER FOREIGN KEY (USER_ID) REFERENCES APP_USERS (ID) ON DELETE CASCADE,
      CONSTRAINT CK_HEALTH_CYCLE_DAYS_FLOW CHECK (FLOW IN ('NONE','SPOTTING','LIGHT','MEDIUM','HEAVY'))
  );
  COMMENT ON TABLE HEALTH_CYCLE_DAYS IS 'Diario del ciclo: sangrado y nota de cada día. FLOW NULL: sin anotar. Dato de salud.';

  ALTER TABLE SHOPPING_LIST_ITEMS ADD COLUMN ADDED_BY_USER_ID BYTEA;
  ALTER TABLE SHOPPING_LIST_ITEMS ADD CONSTRAINT FK_SHOPPING_ITEMS_ADDED_BY FOREIGN KEY (ADDED_BY_USER_ID) REFERENCES APP_USERS (ID) ON DELETE SET NULL;
  CREATE INDEX IX_SHOPPING_ITEMS_ADDED_BY ON SHOPPING_LIST_ITEMS (ADDED_BY_USER_ID);
  COMMENT ON COLUMN SHOPPING_LIST_ITEMS.ADDED_BY_USER_ID IS 'Quién lo apuntó en una lista compartida.';

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fitona_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON HEALTH_CYCLE_DAYS TO fitona_app;
  END IF;
  INSERT INTO flyway_schema_history (installed_rank, version, description, type, script, checksum, installed_by, execution_time, success)
  SELECT max(installed_rank) + 1, '027', 'profile family cycle', 'SQL', 'V027__profile_family_cycle.sql', -759458666, current_user, 0, true FROM flyway_schema_history;
END $fitona$;

SELECT current_database() AS base, max(version) AS version_neon FROM flyway_schema_history WHERE success;
