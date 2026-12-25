-- V029 · Inspiración: vídeos y enlaces guardados, lo que se ha podido recuperar de ellos y su ficha. Datos privados (en cascada con la cuenta).
CREATE TABLE IDEAS (
    ID            BYTEA DEFAULT decode(replace(gen_random_uuid()::text, '-', ''), 'hex') NOT NULL,
    USER_ID       BYTEA             NOT NULL,
    TITLE         VARCHAR(200)  NOT NULL,
    AUTHOR        VARCHAR(120),
    URL           VARCHAR(2000),
    PLATFORM      VARCHAR(12)   NOT NULL,
    REF           VARCHAR(64),
    CATEGORY      VARCHAR(12),
    COVER         TEXT,
    DESCRIPTION   TEXT,
    COMMENTS      TEXT,
    DURATION_S    INTEGER,
    FETCHED_AT    TIMESTAMPTZ(6),
    OWN_TEXT      TEXT,
    TRANSCRIPT    TEXT,
    CARD          TEXT,
    CREATED_AT    TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT PK_IDEAS PRIMARY KEY (ID),
    CONSTRAINT FK_IDEAS_USER FOREIGN KEY (USER_ID) REFERENCES APP_USERS (ID) ON DELETE CASCADE,
    CONSTRAINT CK_IDEAS_PLATFORM CHECK (PLATFORM IN ('YOUTUBE','TIKTOK','INSTAGRAM','WEB','NONE')),
    CONSTRAINT CK_IDEAS_CATEGORY CHECK (CATEGORY IN ('RECIPE','BOOKS','SCREEN','ANIME','CRAFT','TUTORIAL','OTHER'))
);
CREATE INDEX IX_IDEAS_USER ON IDEAS (USER_ID);
CREATE INDEX IX_IDEAS_FETCHED ON IDEAS (FETCHED_AT);
COMMENT ON TABLE IDEAS IS 'Inspiración: vídeos y enlaces guardados con su ficha. Datos privados.';
COMMENT ON COLUMN IDEAS.REF IS 'Identificador del vídeo en su plataforma, para poder verlo dentro de FITona. NULL: desconocido.';
COMMENT ON COLUMN IDEAS.CATEGORY IS 'NULL: aún sin clasificar.';
COMMENT ON COLUMN IDEAS.COVER IS 'Miniatura pequeña en base64: la del vídeo o la que aporta la persona.';
COMMENT ON COLUMN IDEAS.DESCRIPTION IS 'Texto publicado junto al vídeo. El de YouTube se borra o renueva antes de 30 días (condiciones de su API).';
COMMENT ON COLUMN IDEAS.COMMENTS IS 'Comentarios destacados, sin autores. Mismo plazo que DESCRIPTION.';
COMMENT ON COLUMN IDEAS.OWN_TEXT IS 'Texto que aporta la persona.';
COMMENT ON COLUMN IDEAS.TRANSCRIPT IS 'Lo que se dice en el vídeo, escrito por la IA: puede tener errores.';
COMMENT ON COLUMN IDEAS.CARD IS 'Ficha en JSON. Cada dato lleva su origen; lo que no se sabe no aparece.';

ALTER TABLE USER_CONSENTS DROP CONSTRAINT CK_USER_CONSENTS_CODE;
ALTER TABLE USER_CONSENTS ADD CONSTRAINT CK_USER_CONSENTS_CODE CHECK (CONSENT_CODE IN
    ('HEALTH_DATA_PROCESSING','AI_PROCESSING','AI_SHARE_DIARY','AI_SHARE_PANTRY','AI_SHARE_PREFERENCES',
     'AI_SHARE_ACTIVITY','AI_SHARE_PHOTOS','AI_SHARE_HEALTH','AI_SHARE_MONEY','AI_SHARE_WORK','AI_SHARE_CARE','AI_SHARE_WISHES','AI_SHARE_IDEAS',
     'PRODUCT_ANALYTICS','SHARE_PRICES_COMMUNITY','MARKETING_EMAIL'));
