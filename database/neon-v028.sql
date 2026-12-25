DO $fitona$
DECLARE v text;
BEGIN
  SELECT max(version) INTO v FROM flyway_schema_history WHERE success;
  IF v = '028' THEN RETURN; END IF;
  IF v IS NULL OR v <> '027' THEN
    RAISE EXCEPTION 'No se ha cambiado nada: Neon está en la versión % y hace falta la 027. Ejecuta antes database/neon-v027.sql', v;
  END IF;

  -- V028 · Deseos: productos que se quieren comprar, su historial de precios y los avisos al móvil. Datos privados (en cascada con la cuenta).
  CREATE TABLE WISHES (
      ID            BYTEA DEFAULT decode(replace(gen_random_uuid()::text, '-', ''), 'hex') NOT NULL,
      USER_ID       BYTEA             NOT NULL,
      TITLE         VARCHAR(160)  NOT NULL,
      URL           VARCHAR(2000),
      VARIANT       VARCHAR(40),
      TARGET_PRICE  NUMERIC(10,2)        NOT NULL,
      IN_STOCK      INTEGER,
      LAST_STATUS   VARCHAR(12),
      LAST_CHECK_AT TIMESTAMPTZ(6),
      ALERTED       INTEGER           DEFAULT 0 NOT NULL,
      CREATED_AT    TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP NOT NULL,
      CONSTRAINT PK_WISHES PRIMARY KEY (ID),
      CONSTRAINT FK_WISHES_USER FOREIGN KEY (USER_ID) REFERENCES APP_USERS (ID) ON DELETE CASCADE,
      CONSTRAINT CK_WISHES_TARGET CHECK (TARGET_PRICE > 0),
      CONSTRAINT CK_WISHES_STOCK CHECK (IN_STOCK IN (0,1)),
      CONSTRAINT CK_WISHES_ALERTED CHECK (ALERTED IN (0,1)),
      CONSTRAINT CK_WISHES_STATUS CHECK (LAST_STATUS IN ('OK','GENERAL','UNREADABLE','BLOCKED','GONE'))
  );
  CREATE INDEX IX_WISHES_USER ON WISHES (USER_ID);
  CREATE INDEX IX_WISHES_CHECK ON WISHES (LAST_CHECK_AT);
  COMMENT ON TABLE WISHES IS 'Productos que la persona quiere comprar y el precio al que quiere que se le avise. Datos privados.';
  COMMENT ON COLUMN WISHES.VARIANT IS 'Talla o modelo. NULL: no se ha indicado.';
  COMMENT ON COLUMN WISHES.IN_STOCK IS '1 disponible, 0 agotado. NULL: la tienda no lo dice.';
  COMMENT ON COLUMN WISHES.LAST_STATUS IS 'Última lectura: OK, GENERAL (precio del producto, sin poder comprobar la talla), UNREADABLE, BLOCKED o GONE. NULL: aún sin leer.';
  COMMENT ON COLUMN WISHES.ALERTED IS '1: ya se ha avisado de que llegó al precio deseado; vuelve a 0 cuando el precio sube.';

  CREATE TABLE WISH_PRICES (
      WISH_ID     BYTEA             NOT NULL,
      USER_ID     BYTEA             NOT NULL,
      SEEN_ON     DATE                NOT NULL,
      PRICE       NUMERIC(10,2)        NOT NULL,
      CONSTRAINT PK_WISH_PRICES PRIMARY KEY (WISH_ID, SEEN_ON),
      CONSTRAINT FK_WISH_PRICES_WISH FOREIGN KEY (WISH_ID) REFERENCES WISHES (ID) ON DELETE CASCADE,
      CONSTRAINT FK_WISH_PRICES_USER FOREIGN KEY (USER_ID) REFERENCES APP_USERS (ID) ON DELETE CASCADE,
      CONSTRAINT CK_WISH_PRICES_PRICE CHECK (PRICE > 0)
  );
  CREATE INDEX IX_WISH_PRICES_USER ON WISH_PRICES (USER_ID);
  COMMENT ON TABLE WISH_PRICES IS 'Precio en euros visto cada día: leído en la tienda o apuntado a mano. Un día sin fila es un precio desconocido.';

  CREATE TABLE PUSH_SUBSCRIPTIONS (
      ID          BYTEA DEFAULT decode(replace(gen_random_uuid()::text, '-', ''), 'hex') NOT NULL,
      USER_ID     BYTEA             NOT NULL,
      ENDPOINT    VARCHAR(1000) NOT NULL,
      P256DH      VARCHAR(100)  NOT NULL,
      AUTH_SECRET VARCHAR(40)   NOT NULL,
      CREATED_AT  TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP NOT NULL,
      CONSTRAINT PK_PUSH_SUBSCRIPTIONS PRIMARY KEY (ID),
      CONSTRAINT UK_PUSH_SUBSCRIPTIONS_ENDPOINT UNIQUE (ENDPOINT),
      CONSTRAINT FK_PUSH_SUBSCRIPTIONS_USER FOREIGN KEY (USER_ID) REFERENCES APP_USERS (ID) ON DELETE CASCADE
  );
  CREATE INDEX IX_PUSH_SUBSCRIPTIONS_USER ON PUSH_SUBSCRIPTIONS (USER_ID);
  COMMENT ON TABLE PUSH_SUBSCRIPTIONS IS 'Dispositivos a los que se envían avisos (Web Push). Son credenciales del dispositivo: no se exportan.';

  ALTER TABLE USER_CONSENTS DROP CONSTRAINT CK_USER_CONSENTS_CODE;
  ALTER TABLE USER_CONSENTS ADD CONSTRAINT CK_USER_CONSENTS_CODE CHECK (CONSENT_CODE IN
      ('HEALTH_DATA_PROCESSING','AI_PROCESSING','AI_SHARE_DIARY','AI_SHARE_PANTRY','AI_SHARE_PREFERENCES',
       'AI_SHARE_ACTIVITY','AI_SHARE_PHOTOS','AI_SHARE_HEALTH','AI_SHARE_MONEY','AI_SHARE_WORK','AI_SHARE_CARE','AI_SHARE_WISHES',
       'PRODUCT_ANALYTICS','SHARE_PRICES_COMMUNITY','MARKETING_EMAIL'));

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fitona_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON WISHES, WISH_PRICES, PUSH_SUBSCRIPTIONS TO fitona_app;
  END IF;
  INSERT INTO flyway_schema_history (installed_rank, version, description, type, script, checksum, installed_by, execution_time, success)
  SELECT max(installed_rank) + 1, '028', 'wishes', 'SQL', 'V028__wishes.sql', 233196228, current_user, 0, true FROM flyway_schema_history;
END $fitona$;

SELECT current_database() AS base, max(version) AS version_neon FROM flyway_schema_history WHERE success;
