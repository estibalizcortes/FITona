package es.fitona.app.recognize;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

/**
 * Llamada a la API de Gemini (nivel gratuito de Google AI Studio). Sin clave configurada queda desactivada.
 * Nunca se escribe en el registro la foto, el texto ni la clave; la clave viaja en la cabecera, no en la URL.
 */
@ApplicationScoped
public class GeminiClient {

    private static final Logger LOG = Logger.getLogger(GeminiClient.class);
    private static final String ROOT = "https://generativelanguage.googleapis.com";
    private static final String BASE = ROOT + "/v1beta/models/";
    private static final String QUOTA = "Se ha agotado la cuota gratuita de la IA por ahora. Escríbelo a mano o inténtalo más tarde.";

    /** Un vídeo subido a Google para leerlo. */
    public record Uploaded(String name, String uri, String mime) {}

    /** Fallo controlado. {@code status} es el código que ve la persona; nunca 502/503/504 (la app los toma por servidor dormido). */
    public static class AiException extends RuntimeException {
        public final int status;

        public AiException(int status, String message) {
            super(message);
            this.status = status;
        }
    }

    @ConfigProperty(name = "fitona.ai.gemini.api-key")
    Optional<String> apiKey;

    @ConfigProperty(name = "fitona.ai.gemini.model", defaultValue = "gemini-2.5-flash-lite")
    String model;

    @Inject
    ObjectMapper mapper;

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    public boolean enabled() {
        return apiKey.map(k -> !k.isBlank()).orElse(false);
    }

    /** Interpreta un texto y/o una foto de comida. Devuelve una propuesta (puede estar vacía). */
    public List<MealGuesser.Guess> recognize(String text, byte[] image, String mimeType) {
        String body = send(MealGuesser.requestJson(mapper, text, image, mimeType));
        try {
            return MealGuesser.parseResponse(mapper, body);
        } catch (IOException e) {
            LOG.warnf("Respuesta de Gemini ilegible (%s)", e.getClass().getSimpleName());
            throw unavailable();
        }
    }

    /** Lee los datos de un tipo de foto. Lo que no se ve con claridad queda a null. */
    public PhotoReader.Reading read(PhotoKind kind, List<PhotoReader.Image> images) {
        LocalDate today = LocalDate.now(ZoneId.of("Europe/Madrid"));
        String body = send(PhotoReader.requestJson(mapper, kind, images, today));
        try {
            String text = mapper.readTree(body).path("candidates").path(0).path("content").path("parts").path(0).path("text").asText("");
            return PhotoReader.parse(mapper, kind, text, today);
        } catch (IOException e) {
            LOG.warnf("Respuesta de Gemini ilegible (%s)", e.getClass().getSimpleName());
            throw unavailable();
        }
    }

    /** Petición a medida (Inspiración). Un vídeo tarda más en verse que una foto. Devuelve el texto de la respuesta. */
    public String generate(String body) {
        try {
            JsonNode c = mapper.readTree(send(body, Duration.ofMinutes(4))).path("candidates").path(0);
            if ("MAX_TOKENS".equals(c.path("finishReason").asText())) throw new AiException(422, "Hay demasiado contenido para leerlo de una vez. Prueba con un vídeo más corto o con capturas.");
            return c.path("content").path("parts").path(0).path("text").asText("");
        } catch (IOException e) {
            throw unavailable();
        }
    }

    /** Sube un vídeo a Google y espera a que esté listo. Devuelve su nombre («files/…») y su dirección. */
    public Uploaded upload(Path file, String mime) {
        try {
            HttpRequest start = HttpRequest.newBuilder(URI.create(ROOT + "/upload/v1beta/files")).timeout(Duration.ofSeconds(30))
                    .header("x-goog-api-key", apiKey.orElseThrow()).header("X-Goog-Upload-Protocol", "resumable").header("X-Goog-Upload-Command", "start")
                    .header("X-Goog-Upload-Header-Content-Length", String.valueOf(Files.size(file))).header("X-Goog-Upload-Header-Content-Type", mime)
                    .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString("{\"file\":{\"display_name\":\"video\"}}")).build();
            HttpResponse<String> started = ok(http.send(start, HttpResponse.BodyHandlers.ofString()));
            URI to = URI.create(started.headers().firstValue("x-goog-upload-url").orElseThrow(GeminiClient::unavailable));
            if (!"https".equals(to.getScheme()) || !to.getHost().endsWith(".googleapis.com")) throw unavailable();
            HttpRequest send = HttpRequest.newBuilder(to).timeout(Duration.ofMinutes(3)).header("X-Goog-Upload-Offset", "0").header("X-Goog-Upload-Command", "upload, finalize")
                    .POST(HttpRequest.BodyPublishers.ofFile(file)).build();
            JsonNode f = mapper.readTree(ok(http.send(send, HttpResponse.BodyHandlers.ofString())).body()).path("file");
            Uploaded up = new Uploaded(f.path("name").asText(), f.path("uri").asText(), mime);
            if (!up.name().matches("files/[\\w-]+")) throw unavailable();
            for (int i = 0; i < 60 && !"ACTIVE".equals(f.path("state").asText()); i++) {
                if ("FAILED".equals(f.path("state").asText())) throw new AiException(422, "Google no ha podido abrir ese vídeo. Prueba con otro formato o con capturas.");
                Thread.sleep(2000);
                f = mapper.readTree(ok(http.send(file(up).GET().build(), HttpResponse.BodyHandlers.ofString())).body());
            }
            return up;
        } catch (IOException e) {
            LOG.warnf("No se pudo subir el vídeo (%s)", e.getClass().getSimpleName());
            throw unavailable();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw unavailable();
        }
    }

    /** Lo borra ya, sin esperar a las 48 horas de Google. */
    public void delete(Uploaded up) {
        try {
            http.send(file(up).DELETE().build(), HttpResponse.BodyHandlers.discarding());
        } catch (IOException e) {
            LOG.warnf("No se pudo borrar el vídeo de Google; caduca en 48 horas (%s)", e.getClass().getSimpleName());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    private HttpRequest.Builder file(Uploaded up) {
        return HttpRequest.newBuilder(URI.create(ROOT + "/v1beta/" + up.name())).timeout(Duration.ofSeconds(20)).header("x-goog-api-key", apiKey.orElseThrow());
    }

    private static HttpResponse<String> ok(HttpResponse<String> r) {
        if (r.statusCode() == 429) throw new AiException(429, QUOTA);
        if (r.statusCode() / 100 != 2) {
            LOG.warnf("Gemini respondió a la subida con el código %d", r.statusCode());
            throw unavailable();
        }
        return r;
    }

    private String send(String body) {
        return send(body, Duration.ofSeconds(45));
    }

    private String send(String body, Duration timeout) {
        HttpRequest req = HttpRequest.newBuilder(URI.create(BASE + model + ":generateContent"))
                .timeout(timeout)
                .header("Content-Type", "application/json")
                .header("x-goog-api-key", apiKey.orElseThrow())
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build();
        try {
            HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
            int s = res.statusCode();
            if (s == 429) {
                throw new AiException(429, QUOTA);
            }
            if (s / 100 != 2) {
                LOG.warnf("Gemini respondió con el código %d", s);
                throw unavailable();
            }
            return res.body();
        } catch (IOException e) {
            LOG.warnf("Gemini no disponible (%s)", e.getClass().getSimpleName());
            throw unavailable();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw unavailable();
        }
    }

    private static AiException unavailable() {
        return new AiException(424, "La IA no ha podido interpretarlo ahora. Prueba de nuevo o escríbelo.");
    }
}
