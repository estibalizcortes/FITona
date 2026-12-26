-- V030 · Deporte: pasos y mejores tiempos de 1, 5 y 10 km dentro de cada carrera (de una importación; no se calculan en la aplicación).
ALTER TABLE SPORT_SESSIONS ADD COLUMN STEPS INTEGER, ADD COLUMN BEST_1K_S INTEGER, ADD COLUMN BEST_5K_S INTEGER, ADD COLUMN BEST_10K_S INTEGER;
ALTER TABLE SPORT_SESSIONS ADD CONSTRAINT CK_SPORT_SESSIONS_BEST CHECK ((STEPS IS NULL OR STEPS BETWEEN 1 AND 200000)
    AND (BEST_1K_S IS NULL OR BEST_1K_S > 0) AND (BEST_5K_S IS NULL OR BEST_5K_S > 0) AND (BEST_10K_S IS NULL OR BEST_10K_S > 0));
COMMENT ON COLUMN SPORT_SESSIONS.STEPS IS 'Pasos que indica el reloj. NULL: desconocidos.';
COMMENT ON COLUMN SPORT_SESSIONS.BEST_1K_S IS 'Mejor kilómetro seguido dentro de la carrera, en segundos y sin descontar paradas. NULL: desconocido.';
COMMENT ON COLUMN SPORT_SESSIONS.BEST_5K_S IS 'Mejores 5 km seguidos, en segundos y sin descontar paradas. NULL: desconocido.';
COMMENT ON COLUMN SPORT_SESSIONS.BEST_10K_S IS 'Mejores 10 km seguidos, en segundos y sin descontar paradas. NULL: desconocido.';
