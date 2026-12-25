package es.fitona.app.recognize;

import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import es.fitona.app.security.CurrentUser;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.util.ArrayDeque;
import java.util.Base64;
import java.util.Deque;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/** Puerta única hacia la IA: permiso por categoría de datos, límite de consultas por persona y validación de las imágenes. */
@ApplicationScoped
public class AiGate {

    static final int MAX_IMAGE_BYTES = 1_400_000;
    /** Un PDF no se puede reducir en el móvil como una foto. */
    static final int MAX_PDF_BYTES = 3_000_000;
    private static final int MAX_CALLS_PER_HOUR = 20;
    // shortcut: contador en memoria de esta instancia (se pierde al reiniciar); pasar a tabla si hay varias instancias.
    private static final Map<UUID, Deque<Long>> CALLS = new ConcurrentHashMap<>();

    @Inject
    Db db;

    @Inject
    CurrentUser user;

    /** Estado vigente = última decisión (las retiradas son filas nuevas con GRANTED = FALSE). */
    public boolean consent(String code) {
        Boolean granted = db.queryOne("SELECT GRANTED FROM USER_CONSENTS WHERE USER_ID = ? AND CONSENT_CODE = ? "
                + "ORDER BY DECIDED_AT DESC, ID DESC FETCH FIRST 1 ROWS ONLY", ps -> {
            ps.setBytes(1, Ids.toRaw(user.id()));
            ps.setString(2, code);
        }, rs -> rs.getBoolean(1));
        return Boolean.TRUE.equals(granted);
    }

    public void setConsent(String code, String version, boolean granted) {
        if (consent(code) == granted) return;
        db.update("INSERT INTO USER_CONSENTS (USER_ID, CONSENT_CODE, POLICY_VERSION, GRANTED, DECISION_SOURCE) VALUES (?, ?, ?, "
                + (granted ? "TRUE" : "FALSE") + ", 'FEATURE_PROMPT')", ps -> {
            ps.setBytes(1, Ids.toRaw(user.id()));
            ps.setString(2, code);
            ps.setString(3, version);
        });
    }

    /** Apunta una consulta; false si la persona ya ha hecho las de esta hora (el límite es común a toda la aplicación). */
    public boolean allowCall() {
        Deque<Long> calls = CALLS.computeIfAbsent(user.id(), k -> new ArrayDeque<>());
        long now = System.currentTimeMillis();
        synchronized (calls) {
            while (!calls.isEmpty() && now - calls.peekFirst() > 3_600_000L) calls.pollFirst();
            if (calls.size() >= MAX_CALLS_PER_HOUR) return false;
            calls.addLast(now);
            return true;
        }
    }

    /** Descodifica y comprueba una imagen: tamaño y que la cabecera real del archivo sea la del tipo declarado. */
    public static byte[] decode(String base64, String mime) {
        if (mime == null) throw new IllegalArgumentException("Falta el tipo de imagen.");
        byte[] b;
        try {
            b = Base64.getDecoder().decode(base64);
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("La imagen no es válida.");
        }
        if (b.length > (mime.equals("application/pdf") ? MAX_PDF_BYTES : MAX_IMAGE_BYTES)) throw new IllegalArgumentException("El archivo es demasiado grande.");
        if (!matchesMime(b, mime)) throw new IllegalArgumentException("La imagen no es válida.");
        return b;
    }

    private static boolean matchesMime(byte[] b, String mime) {
        if (b.length < 12) return false;
        return switch (mime) {
            case "image/jpeg" -> (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF;
            case "image/png" -> (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G';
            case "image/webp" -> b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P';
            case "application/pdf" -> b[0] == '%' && b[1] == 'P' && b[2] == 'D' && b[3] == 'F';
            default -> false;
        };
    }
}
