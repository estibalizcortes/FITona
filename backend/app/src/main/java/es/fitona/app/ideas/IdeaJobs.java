package es.fitona.app.ideas;

import com.fasterxml.jackson.databind.ObjectMapper;
import es.fitona.app.infra.ConflictException;
import es.fitona.app.recognize.GeminiClient;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.io.IOException;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Semaphore;
import org.jboss.logging.Logger;

/**
 * Lectura con IA en segundo plano: ver un vídeo tarda más de lo que el iPhone espera una respuesta. El móvil pregunta cada pocos segundos.
 * El resultado es una PROPUESTA que vive en memoria; no se guarda nada hasta que la persona lo confirma.
 */
@ApplicationScoped
public class IdeaJobs {

    /** {@code status}: WORKING, DONE (con propuesta) o ERROR (con el motivo). */
    public record State(String status, IdeaReader.Proposal proposal, String error) {}

    private record Job(UUID user, State state, long at) {}

    private static final Logger LOG = Logger.getLogger(IdeaJobs.class);
    private static final long TTL_MS = 60 * 60_000;

    private final Map<UUID, Job> jobs = new ConcurrentHashMap<>();
    private final Semaphore slots = new Semaphore(3);

    @Inject
    GeminiClient gemini;

    @Inject
    IdeaUploads uploads;

    @Inject
    ObjectMapper mapper;

    /** {@code saved}: ficha actual, para pedir solo lo que falta. {@code upload}: vídeo subido, o null. */
    public synchronized void start(UUID user, UUID idea, IdeaReader.Material m, UUID upload, String title, String saved) {
        jobs.values().removeIf(j -> System.currentTimeMillis() - j.at() > TTL_MS);
        if (jobs.values().stream().anyMatch(j -> j.user().equals(user) && j.state().status().equals("WORKING"))) throw new ConflictException("Todavía estoy leyendo otra inspiración. Espera a que termine.");
        put(user, idea, new State("WORKING", null, null));
        Thread.ofVirtual().start(() -> put(user, idea, run(user, m, upload, title, saved)));
    }

    /** null si no hay ninguna lectura (o se perdió porque el servidor se reinició). */
    public State state(UUID user, UUID idea) {
        Job j = jobs.get(idea);
        return j == null || !j.user().equals(user) ? null : j.state();
    }

    public void forget(UUID user, UUID idea) {
        if (state(user, idea) != null) jobs.remove(idea);
    }

    private void put(UUID user, UUID idea, State s) {
        jobs.put(idea, new Job(user, s, System.currentTimeMillis()));
    }

    private State run(UUID user, IdeaReader.Material m, UUID upload, String title, String saved) {
        GeminiClient.Uploaded sent = null;
        slots.acquireUninterruptibly();
        try {
            if (upload != null) {
                var file = uploads.file(user, upload);
                sent = gemini.upload(file, IdeaUploads.mime(file));
                m = new IdeaReader.Material(sent.uri(), sent.mime(), null, m.images(), m.texts());
            }
            return new State("DONE", IdeaReader.parse(mapper, m, gemini.generate(IdeaReader.requestJson(mapper, m, title, saved))), null);
        } catch (GeminiClient.AiException e) {
            boolean video = m.videoUri() != null && e.status == 424;
            return new State("ERROR", null, video ? "Google no ha podido ver ese vídeo: puede ser privado, tener restricciones o ser demasiado largo. Prueba a subirlo tú o con capturas." : e.getMessage());
        } catch (IOException | RuntimeException e) {
            // Nunca se escribe el contenido, solo el tipo de fallo.
            LOG.warnf("No se pudo leer una inspiración (%s)", e.getClass().getSimpleName());
            return new State("ERROR", null, "No he podido leerlo. Prueba de nuevo o complétalo a mano.");
        } finally {
            slots.release();
            if (sent != null) gemini.delete(sent);
            if (upload != null) uploads.discard(upload);
        }
    }
}
