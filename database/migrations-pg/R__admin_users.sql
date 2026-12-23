-- FITona · PostgreSQL · Gestión de cuentas desde la base de datos (solo la propietaria).
--   SELECT * FROM admin_users;
--   SELECT reset_password('correo@ejemplo.com', 'la contraseña nueva');
--   SELECT change_email('correo@ejemplo.com', 'nuevo@ejemplo.com');
--   SELECT change_name('correo@ejemplo.com', 'Martín');
-- Las contraseñas no se pueden consultar: solo se guarda su hash.
CREATE OR REPLACE VIEW admin_users AS
SELECT p.display_name AS name, c.email_norm AS email, c.created_at,
       (SELECT max(s.created_at) FROM auth_sessions s WHERE s.user_id = c.user_id) AS last_login_at
  FROM user_credentials c LEFT JOIN user_profiles p ON p.user_id = c.user_id;
COMMENT ON VIEW admin_users IS 'Cuentas de FITona para la propietaria: nombre, correo, alta y último inicio de sesión conservado.';

CREATE OR REPLACE FUNCTION change_email(p_email TEXT, p_new_email TEXT) RETURNS TEXT
LANGUAGE plpgsql SET search_path = public, pg_temp AS $fn$
DECLARE
    v_user BYTEA;
    v_new  TEXT := lower(trim(p_new_email));
BEGIN
    IF v_new IS NULL OR length(v_new) > 254 OR v_new !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' THEN
        RAISE EXCEPTION 'El correo nuevo no es válido. No se ha cambiado nada.';
    END IF;
    SELECT user_id INTO v_user FROM user_credentials WHERE email_norm = lower(trim(p_email));
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'No hay ninguna cuenta con el correo %. No se ha cambiado nada.', p_email;
    END IF;
    IF EXISTS (SELECT 1 FROM user_credentials WHERE email_norm = v_new) THEN
        RAISE EXCEPTION 'Ya hay una cuenta con el correo %. No se ha cambiado nada.', v_new;
    END IF;
    UPDATE user_credentials SET email_norm = v_new WHERE user_id = v_user;
    DELETE FROM auth_sessions WHERE user_id = v_user; -- vuelve a entrar con el correo nuevo
    RETURN 'Correo cambiado a ' || v_new;
END $fn$;

CREATE OR REPLACE FUNCTION change_name(p_email TEXT, p_name TEXT) RETURNS TEXT
LANGUAGE plpgsql SET search_path = public, pg_temp AS $fn$
DECLARE
    v_user BYTEA;
    v_name TEXT := trim(p_name);
BEGIN
    IF v_name IS NULL OR length(v_name) NOT BETWEEN 1 AND 80 THEN
        RAISE EXCEPTION 'El nombre debe tener entre 1 y 80 caracteres. No se ha cambiado nada.';
    END IF;
    SELECT user_id INTO v_user FROM user_credentials WHERE email_norm = lower(trim(p_email));
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'No hay ninguna cuenta con el correo %. No se ha cambiado nada.', p_email;
    END IF;
    INSERT INTO user_profiles (user_id, display_name) VALUES (v_user, v_name)
    ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name,
        row_version = user_profiles.row_version + 1, updated_at = CURRENT_TIMESTAMP;
    RETURN 'Nombre cambiado a ' || v_name;
END $fn$;

-- Genera el mismo formato que PasswordHasher.java (pbkdf2$iteraciones$sal$hash). Usa el mínimo que admite la aplicación,
-- que lo refuerza sola hasta sus iteraciones la primera vez que la persona entra.
CREATE OR REPLACE FUNCTION reset_password(p_email TEXT, p_password TEXT) RETURNS TEXT
LANGUAGE plpgsql SET search_path = public, pg_temp AS $fn$
DECLARE
    v_iterations CONSTANT INT := 100000;
    v_user  BYTEA;
    v_key   BYTEA := convert_to(p_password, 'UTF8');
    v_ikey  BYTEA := decode(repeat('36', 64), 'hex');
    v_okey  BYTEA := decode(repeat('5c', 64), 'hex');
    v_salt  BYTEA := uuid_send(gen_random_uuid());
    v_block BYTEA;
    v_acc   BIT(256);
    v_out   BYTEA := decode(repeat('00', 32), 'hex');
BEGIN
    IF p_password IS NULL OR length(p_password) NOT BETWEEN 4 AND 128 THEN
        RAISE EXCEPTION 'La contraseña debe tener entre 4 y 128 caracteres. No se ha cambiado nada.';
    END IF;
    SELECT user_id INTO v_user FROM user_credentials WHERE email_norm = lower(trim(p_email));
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'No hay ninguna cuenta con el correo %. No se ha cambiado nada.', p_email;
    END IF;

    -- PBKDF2-HMAC-SHA256, un bloque de 256 bits (RFC 8018), sin extensiones.
    IF length(v_key) > 64 THEN v_key := sha256(v_key); END IF;
    FOR i IN 0 .. length(v_key) - 1 LOOP
        v_ikey := set_byte(v_ikey, i, get_byte(v_key, i) # 54);
        v_okey := set_byte(v_okey, i, get_byte(v_key, i) # 92);
    END LOOP;
    v_block := sha256(v_okey || sha256(v_ikey || v_salt || '\x00000001'::bytea));
    v_acc := ('x' || encode(v_block, 'hex'))::bit(256);
    FOR i IN 2 .. v_iterations LOOP
        v_block := sha256(v_okey || sha256(v_ikey || v_block));
        v_acc := v_acc # ('x' || encode(v_block, 'hex'))::bit(256);
    END LOOP;
    FOR i IN 0 .. 31 LOOP
        v_out := set_byte(v_out, i, substring(v_acc FROM i * 8 + 1 FOR 8)::bit(8)::int);
    END LOOP;

    UPDATE user_credentials
       SET password_hash = 'pbkdf2$' || v_iterations || '$' || encode(v_salt, 'base64') || '$' || encode(v_out, 'base64')
     WHERE user_id = v_user;
    DELETE FROM auth_sessions WHERE user_id = v_user; -- quien tuviera la sesión abierta tiene que volver a entrar
    RETURN 'Contraseña cambiada para ' || lower(trim(p_email));
END $fn$;
-- La aplicación (fitona_app) no puede ejecutarlas: solo quien entra en la base como propietaria.
REVOKE ALL ON FUNCTION reset_password(TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION change_email(TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION change_name(TEXT, TEXT) FROM PUBLIC;
