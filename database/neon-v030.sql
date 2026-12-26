DO $fitona$
DECLARE v text;
BEGIN
  SELECT max(version) INTO v FROM flyway_schema_history WHERE success;
  IF v = '030' THEN RETURN; END IF;
  IF v IS NULL OR v <> '029' THEN
    RAISE EXCEPTION 'No se ha cambiado nada: Neon está en la versión % y hace falta la 029. Ejecuta antes database/neon-v029.sql', v;
  END IF;

  -- V030 · Deporte: pasos y mejores tiempos de 1, 5 y 10 km dentro de cada carrera (de una importación; no se calculan en la aplicación).
  ALTER TABLE SPORT_SESSIONS ADD COLUMN STEPS INTEGER, ADD COLUMN BEST_1K_S INTEGER, ADD COLUMN BEST_5K_S INTEGER, ADD COLUMN BEST_10K_S INTEGER;
  ALTER TABLE SPORT_SESSIONS ADD CONSTRAINT CK_SPORT_SESSIONS_BEST CHECK ((STEPS IS NULL OR STEPS BETWEEN 1 AND 200000)
      AND (BEST_1K_S IS NULL OR BEST_1K_S > 0) AND (BEST_5K_S IS NULL OR BEST_5K_S > 0) AND (BEST_10K_S IS NULL OR BEST_10K_S > 0));
  COMMENT ON COLUMN SPORT_SESSIONS.STEPS IS 'Pasos que indica el reloj. NULL: desconocidos.';
  COMMENT ON COLUMN SPORT_SESSIONS.BEST_1K_S IS 'Mejor kilómetro seguido dentro de la carrera, en segundos y sin descontar paradas. NULL: desconocido.';
  COMMENT ON COLUMN SPORT_SESSIONS.BEST_5K_S IS 'Mejores 5 km seguidos, en segundos y sin descontar paradas. NULL: desconocido.';
  COMMENT ON COLUMN SPORT_SESSIONS.BEST_10K_S IS 'Mejores 10 km seguidos, en segundos y sin descontar paradas. NULL: desconocido.';

  INSERT INTO flyway_schema_history (installed_rank, version, description, type, script, checksum, installed_by, execution_time, success)
  SELECT max(installed_rank) + 1, '030', 'sport history', 'SQL', 'V030__sport_history.sql', 1918481771, current_user, 0, true FROM flyway_schema_history;
END $fitona$;

SELECT current_database() AS base, max(version) AS version_neon FROM flyway_schema_history WHERE success;
