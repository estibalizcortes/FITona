package es.fitona.app.recognize;

import es.fitona.app.api.FoodDto;
import es.fitona.app.api.PortionDto;
import es.fitona.app.api.ProblemMapper;
import es.fitona.app.catalog.FoodService;
import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import es.fitona.app.security.CurrentUser;
import jakarta.inject.Inject;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.math.BigDecimal;
import java.util.ArrayDeque;
import java.util.Base64;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * «¿Qué has comido?»: interpreta un texto o una foto y PROPONE alimentos del catálogo con cantidades. No guarda nada:
 * la persona revisa, corrige y confirma, y el registro lo hace el diario de siempre (el motor calcula los nutrientes).
 * Con Gemini activo y consentimiento, texto y foto se envían a Google; sin ellos, el texto se trocea en el servidor.
 */
@Path("/api/v1/diary/recognize")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class RecognitionResource {

    private static final String CONSENT_CODE = "AI_SHARE_PHOTOS";
    private static final String CONSENT_VERSION = "photo-1";
    private static final int MAX_IMAGE_BYTES = 1_400_000;
    private static final int MAX_AI_CALLS_PER_HOUR = 20;
    // shortcut: contador en memoria de esta instancia (se pierde al reiniciar); pasar a tabla si hay varias instancias.
    private static final Map<UUID, Deque<Long>> AI_CALLS = new ConcurrentHashMap<>();

    public record Request(
            @Size(max = 500) String text,
            @Size(max = 1_900_000) String image,
            @Pattern(regexp = "image/(jpeg|png|webp)") String mimeType) {}

    /**
     * {@code status}: CONFIRMED (la persona escribió los gramos), ESTIMATED (medida casera, porción habitual del catálogo o
     * cálculo de la IA: hay que revisarla) o UNKNOWN (sin cantidad: se pide, nunca se inventa). {@code basis} dice de dónde sale.
     */
    public record Item(String name, BigDecimal grams, List<FoodDto> candidates, BigDecimal quantity, String unitCode, String status,
                       String basis) {}

    public record Proposal(String source, List<Item> items) {}

    public record Status(boolean available, boolean consent) {}

    @Inject
    GeminiClient gemini;

    @Inject
    FoodService foods;

    @Inject
    Db db;

    @Inject
    CurrentUser user;

    @GET
    @Path("/status")
    public Status status() {
        return new Status(gemini.enabled(), consent());
    }

    @POST
    @Path("/consent")
    public Status grant() {
        if (!consent()) setConsent("TRUE");
        return status();
    }

    @DELETE
    @Path("/consent")
    public Status withdraw() {
        if (consent()) setConsent("FALSE");
        return status();
    }

    @POST
    public Response recognize(@Valid Request req) {
        boolean hasText = req.text() != null && !req.text().isBlank();
        boolean hasImage = req.image() != null && !req.image().isBlank();
        if (!hasText && !hasImage) throw new IllegalArgumentException("Escribe lo que has comido o elige una foto.");

        byte[] image = null;
        if (hasImage) {
            if (req.mimeType() == null) throw new IllegalArgumentException("Falta el tipo de imagen.");
            try {
                image = Base64.getDecoder().decode(req.image());
            } catch (IllegalArgumentException e) {
                throw new IllegalArgumentException("La imagen no es válida.");
            }
            if (image.length > MAX_IMAGE_BYTES) throw new IllegalArgumentException("La foto es demasiado grande.");
            if (!matchesMime(image, req.mimeType())) throw new IllegalArgumentException("La imagen no es válida.");
        }

        boolean ai = gemini.enabled() && consent();
        if (image != null && !ai) {
            return gemini.enabled()
                    ? ProblemMapper.problem(403, "Falta tu permiso", "Para interpretar fotos acepta antes que se envíen a Google (Gemini).")
                    : ProblemMapper.problem(409, "Foto no disponible", "El reconocimiento de fotos no está activado en este servidor.");
        }

        List<MealGuesser.Guess> guesses = null;
        String source = "AI";
        if (ai) {
            if (!allowAiCall(user.id())) {
                return ProblemMapper.problem(429, "Demasiadas consultas", "Has llegado al límite de consultas de IA por hora. Escribe lo que has comido o inténtalo más tarde.");
            }
            try {
                guesses = gemini.recognize(hasText ? req.text() : null, image, req.mimeType());
            } catch (GeminiClient.AiException e) {
                if (image != null) return ProblemMapper.problem(e.status, "La IA no ha podido ayudar", e.getMessage());
                // Solo texto: si la IA falla se interpreta sin ella en vez de dejar a la persona sin nada.
            }
        }
        if (guesses == null) {
            guesses = MealGuesser.splitText(req.text());
            source = "LOCAL";
        }
        boolean fromAi = "AI".equals(source);
        List<Item> items = guesses.stream().map(g -> item(g, fromAi)).toList();
        return Response.ok(new Proposal(source, items)).build();
    }

    /** Cantidad del primer candidato: gramos escritos > medida casera con porción del catálogo > porción habitual > desconocida. */
    private Item item(MealGuesser.Guess g, boolean fromAi) {
        List<FoodDto> cands = candidates(g.name());
        PortionDto first = null;
        if (g.grams() != null) {
            return new Item(g.name(), g.grams(), cands, null, null, fromAi ? "ESTIMATED" : "CONFIRMED", fromAi ? "AI" : "TEXT_GRAMS");
        }
        FoodDto food = cands.isEmpty() ? null : cands.get(0);
        if (g.unitCode() != null) {
            first = portion(food, g.unitCode());
            BigDecimal grams = first == null ? null : g.quantity().multiply(first.grams()).setScale(0, java.math.RoundingMode.HALF_UP);
            // Sin esa medida en el alimento no se adivina: se conserva lo dicho y se pide al usuario.
            return new Item(g.name(), grams, cands, g.quantity(), g.unitCode(), grams == null ? "UNKNOWN" : "ESTIMATED", "HOUSEHOLD");
        }
        for (String code : List.of("SERVING", "PORTION")) {
            first = portion(food, code);
            if (first != null) return new Item(g.name(), first.grams(), cands, BigDecimal.ONE, code, "ESTIMATED", "TYPICAL_PORTION");
        }
        return new Item(g.name(), null, cands, null, null, "UNKNOWN", null);
    }

    private static PortionDto portion(FoodDto food, String unitCode) {
        if (food == null || food.portions() == null) return null;
        return food.portions().stream().filter(p -> unitCode.equals(p.unitCode())).findFirst().orElse(null);
    }

    /** La cabecera real del archivo debe corresponder al tipo declarado (no se acepta cualquier cosa como «imagen»). */
    private static boolean matchesMime(byte[] b, String mime) {
        if (b.length < 12) return false;
        return switch (mime) {
            case "image/jpeg" -> (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF;
            case "image/png" -> (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G';
            case "image/webp" -> b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P';
            default -> false;
        };
    }

    /** Hasta 3 alimentos del catálogo con datos nutricionales: primero el nombre entero y, si no hay, sus palabras largas. */
    private List<FoodDto> candidates(String name) {
        for (String q : MealGuesser.searchQueries(name)) {
            if (!q.matches(".*\\p{L}.*")) continue;
            List<FoodDto> found = foods.search(user.id(), q, 5, null).stream().filter(FoodDto::hasNutrients).limit(3).toList();
            if (!found.isEmpty()) return found;
        }
        return List.of();
    }

    private static boolean allowAiCall(UUID u) {
        Deque<Long> calls = AI_CALLS.computeIfAbsent(u, k -> new ArrayDeque<>());
        long now = System.currentTimeMillis();
        synchronized (calls) {
            while (!calls.isEmpty() && now - calls.peekFirst() > 3_600_000L) calls.pollFirst();
            if (calls.size() >= MAX_AI_CALLS_PER_HOUR) return false;
            calls.addLast(now);
            return true;
        }
    }

    /** Estado vigente = última decisión (las retiradas son filas nuevas con GRANTED = FALSE). */
    private boolean consent() {
        Boolean granted = db.queryOne("SELECT GRANTED FROM USER_CONSENTS WHERE USER_ID = ? AND CONSENT_CODE = '" + CONSENT_CODE
                + "' ORDER BY DECIDED_AT DESC, ID DESC FETCH FIRST 1 ROWS ONLY",
                ps -> ps.setBytes(1, Ids.toRaw(user.id())), rs -> rs.getBoolean(1));
        return Boolean.TRUE.equals(granted);
    }

    private void setConsent(String granted) {
        db.update("INSERT INTO USER_CONSENTS (USER_ID, CONSENT_CODE, POLICY_VERSION, GRANTED, DECISION_SOURCE) VALUES (?, '"
                + CONSENT_CODE + "', '" + CONSENT_VERSION + "', " + granted + ", 'FEATURE_PROMPT')",
                ps -> ps.setBytes(1, Ids.toRaw(user.id())));
    }
}
