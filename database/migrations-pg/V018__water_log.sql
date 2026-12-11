-- V018 · Registro de agua (opcional): una fila por toma, en mililitros. Datos privados; borrar APP_USERS los elimina en cascada.
CREATE TABLE WATER_LOGS (
    ID          BYTEA DEFAULT decode(replace(gen_random_uuid()::text, '-', ''), 'hex') NOT NULL,
    USER_ID     BYTEA             NOT NULL,
    LOG_DATE    DATE              NOT NULL,
    ML          INTEGER           NOT NULL,
    CREATED_AT  TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT PK_WATER_LOGS PRIMARY KEY (ID),
    CONSTRAINT FK_WATER_LOGS_USER FOREIGN KEY (USER_ID) REFERENCES APP_USERS (ID) ON DELETE CASCADE,
    CONSTRAINT CK_WATER_LOGS_ML CHECK (ML BETWEEN 1 AND 5000)
);
CREATE INDEX IX_WATER_LOGS_USER ON WATER_LOGS (USER_ID, LOG_DATE);
COMMENT ON TABLE WATER_LOGS IS 'Tomas de agua de la persona (ml). Opcional; sin objetivo médico.';
