package es.fitona.app.ideas;

import es.fitona.app.infra.ConflictException;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.ws.rs.NotFoundException;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/** Vídeos que se están subiendo, por trozos (el servidor gratuito no podría con uno entero en memoria). Se borran al leerlos o a la media hora. */
@ApplicationScoped
public class IdeaUploads {

    static final long MAX_BYTES = 80_000_000;
    private static final int MAX_AT_ONCE = 4;
    private static final long TTL_MS = 30 * 60_000;

    private record Upload(UUID user, Path file, long at) {}

    private final Map<UUID, Upload> uploads = new ConcurrentHashMap<>();

    /** Uno por persona: al empezar otro se descarta el anterior. */
    public synchronized UUID start(UUID user) {
        uploads.forEach((id, u) -> {
            if (u.user().equals(user) || System.currentTimeMillis() - u.at() > TTL_MS) discard(id);
        });
        if (uploads.size() >= MAX_AT_ONCE) throw new ConflictException("Ahora mismo se están subiendo varios vídeos. Prueba dentro de unos minutos.");
        try {
            UUID id = UUID.randomUUID();
            uploads.put(id, new Upload(user, Files.createTempFile("fitona-", ".video"), System.currentTimeMillis()));
            return id;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** {@code offset}: por dónde va. Si se repite un trozo que ya llegó (la red falló al responder), se da por bueno. */
    public void append(UUID user, UUID id, long offset, byte[] part) {
        Upload u = own(user, id);
        synchronized (u) {
            try {
                long size = Files.size(u.file());
                if (offset + part.length == size) return;
                if (offset != size) throw new ConflictException("El vídeo ha llegado incompleto. Vuelve a subirlo.");
                if (size + part.length > MAX_BYTES) throw new IllegalArgumentException("El vídeo pesa más de 80 MB. Recórtalo o sube capturas.");
                if (size == 0 && mime(part) == null) throw new IllegalArgumentException("Ese archivo no es un vídeo que pueda leer. Prueba con MP4 o MOV.");
                Files.write(u.file(), part, StandardOpenOption.APPEND);
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        }
    }

    public Path file(UUID user, UUID id) {
        return own(user, id).file();
    }

    public void discard(UUID id) {
        Upload u = uploads.remove(id);
        if (u == null) return;
        try {
            Files.deleteIfExists(u.file());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private Upload own(UUID user, UUID id) {
        Upload u = uploads.get(id);
        if (u == null || !u.user().equals(user)) throw new NotFoundException();
        return u;
    }

    /** Tipo real según la cabecera del archivo (no el que dice el móvil); null si no es un vídeo conocido. */
    static String mime(byte[] b) {
        if (b.length < 12) return null;
        if (b[4] == 'f' && b[5] == 't' && b[6] == 'y' && b[7] == 'p') return b[8] == 'q' && b[9] == 't' ? "video/quicktime" : "video/mp4";
        return (b[0] & 0xFF) == 0x1A && (b[1] & 0xFF) == 0x45 && (b[2] & 0xFF) == 0xDF && (b[3] & 0xFF) == 0xA3 ? "video/webm" : null;
    }

    static String mime(Path file) {
        try (var in = Files.newInputStream(file)) {
            return mime(in.readNBytes(12));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
