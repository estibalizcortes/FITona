-- V031 · Lectura: biblioteca importada de Mistbook. Datos privados (en cascada con la cuenta).
CREATE TABLE READING_IMPORTS (
    USER_ID       BYTEA             NOT NULL,
    EXPORTED_AT   TIMESTAMPTZ(6) NOT NULL,
    EXTRA         TEXT                NOT NULL,
    CONSTRAINT PK_READING_IMPORTS PRIMARY KEY (USER_ID),
    CONSTRAINT FK_READING_IMPORTS_USER FOREIGN KEY (USER_ID) REFERENCES APP_USERS (ID) ON DELETE CASCADE
);
COMMENT ON TABLE READING_IMPORTS IS 'Última exportación de Mistbook que ha subido cada persona. Datos privados.';
COMMENT ON COLUMN READING_IMPORTS.EXPORTED_AT IS 'Cuándo se hizo la exportación: una más antigua no puede pisar a otra más reciente.';
COMMENT ON COLUMN READING_IMPORTS.EXTRA IS 'Lo que trae el archivo además de los libros (listas, compras, estanterías), en JSON y sin tocar.';

CREATE TABLE READING_BOOKS (
    ID               BYTEA DEFAULT decode(replace(gen_random_uuid()::text, '-', ''), 'hex') NOT NULL,
    USER_ID          BYTEA             NOT NULL,
    SOURCE_ID        VARCHAR(200)  NOT NULL,
    RAW_JSON         TEXT                NOT NULL,
    COVER            TEXT,
    COVER_CHECKED_AT TIMESTAMPTZ(6),
    CREATED_AT       TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT PK_READING_BOOKS PRIMARY KEY (ID),
    CONSTRAINT UQ_READING_BOOKS_SOURCE UNIQUE (USER_ID, SOURCE_ID),
    CONSTRAINT FK_READING_BOOKS_USER FOREIGN KEY (USER_ID) REFERENCES APP_USERS (ID) ON DELETE CASCADE
);
COMMENT ON TABLE READING_BOOKS IS 'Libros de cada persona. Un libro de Mistbook solo puede estar una vez. Datos privados.';
COMMENT ON COLUMN READING_BOOKS.SOURCE_ID IS 'Identificador del libro en Mistbook (suele ser el ISBN de la edición).';
COMMENT ON COLUMN READING_BOOKS.RAW_JSON IS 'El libro tal como lo exporta Mistbook, completo: estado, estrellas, reseña, sesiones y lo que aún no se usa.';
COMMENT ON COLUMN READING_BOOKS.COVER IS 'Portada pequeña como «data:». NULL: sin portada.';
COMMENT ON COLUMN READING_BOOKS.COVER_CHECKED_AT IS 'Cuándo se buscó la portada. NULL: aún sin buscar.';
