package es.fitona.app.recognize;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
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
    private static final String BASE = "https://generativelanguage.googleapis.com/v1beta/models/";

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

    /** Interpreta un texto y/o una foto. Devuelve una propuesta (puede estar vacía). */
    public List<MealGuesser.Guess> recognize(String text, byte[] image, String mimeType) {
        String body = MealGuesser.requestJson(mapper, text, image, mimeType);
        HttpRequest req = HttpRequest.newBuilder(URI.create(BASE + model + ":generateContent"))
                .timeout(Duration.ofSeconds(30))
                .header("Content-Type", "application/json")
                .header("x-goog-api-key", apiKey.orElseThrow())
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build();
        try {
            HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
            int s = res.statusCode();
            if (s == 429) {
                throw new AiException(429, "Se ha agotado la cuota gratuita de la IA por ahora. Escribe lo que has comido o inténtalo más tarde.");
            }
            if (s / 100 != 2) {
                LOG.warnf("Gemini respondió con el código %d", s);
                throw unavailable();
            }
            return MealGuesser.parseResponse(mapper, res.body());
        } catch (IOException e) {
            LOG.warnf("Gemini no disponible o respuesta ilegible (%s)", e.getClass().getSimpleName());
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
