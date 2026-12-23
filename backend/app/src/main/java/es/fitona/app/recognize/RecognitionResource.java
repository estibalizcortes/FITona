package es.fitona.app.recognize;

import es.fitona.app.api.FoodDto;
import es.fitona.app.api.PortionDto;
import es.fitona.app.api.ProblemMapper;
import es.fitona.app.catalog.FoodService;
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
import java.util.List;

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
    AiGate gate;

    @Inject
    CurrentUser user;

    @GET
    @Path("/status")
    public Status status() {
        return new Status(gemini.enabled(), gate.consent(CONSENT_CODE));
    }

    @POST
    @Path("/consent")
    public Status grant() {
        gate.setConsent(CONSENT_CODE, CONSENT_VERSION, true);
        return status();
    }

    @DELETE
    @Path("/consent")
    public Status withdraw() {
        gate.setConsent(CONSENT_CODE, CONSENT_VERSION, false);
        return status();
    }

    @POST
    public Response recognize(@Valid Request req) {
        boolean hasText = req.text() != null && !req.text().isBlank();
        boolean hasImage = req.image() != null && !req.image().isBlank();
        if (!hasText && !hasImage) throw new IllegalArgumentException("Escribe lo que has comido o elige una foto.");

        byte[] image = null;
        if (hasImage) {
            image = AiGate.decode(req.image(), req.mimeType());
        }

        boolean ai = gemini.enabled() && gate.consent(CONSENT_CODE);
        if (image != null && !ai) {
            return gemini.enabled()
                    ? ProblemMapper.problem(403, "Falta tu permiso", "Para interpretar fotos acepta antes que se envíen a Google (Gemini).")
                    : ProblemMapper.problem(409, "Foto no disponible", "El reconocimiento de fotos no está activado en este servidor.");
        }

        List<MealGuesser.Guess> guesses = null;
        String source = "AI";
        if (ai) {
            if (!gate.allowCall()) {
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

    /** Hasta 3 alimentos del catálogo con datos nutricionales: primero el nombre entero y, si no hay, sus palabras largas. */
    private List<FoodDto> candidates(String name) {
        for (String q : MealGuesser.searchQueries(name)) {
            if (!q.matches(".*\\p{L}.*")) continue;
            List<FoodDto> found = foods.search(user.id(), q, 5, null).stream().filter(FoodDto::hasNutrients).limit(3).toList();
            if (!found.isEmpty()) return found;
        }
        return List.of();
    }

}
