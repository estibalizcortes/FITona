package es.fitona.app.diary;

import es.fitona.app.api.DiaryDto;
import es.fitona.app.api.RecipeDto;
import es.fitona.app.goal.NutritionGoalService;
import es.fitona.app.recipes.RecipeService;
import es.fitona.app.security.CurrentUser;
import jakarta.inject.Inject;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

/**
 * Suma lo registrado en el día y propone cenas entre las recetas de la propia persona que caben en lo que queda de su objetivo
 * orientativo. Es cálculo determinista (sin IA); sin perfil o sin datos de energía no se inventa nada. Sin tono de culpa:
 * pasarse del objetivo no restringe ni avisa, solo se ofrecen las opciones más ligeras.
 */
@Path("/api/v1/diary/dinner")
@Produces(MediaType.APPLICATION_JSON)
public class DinnerResource {

    public record Suggestion(UUID recipeId, String title, BigDecimal kcalPerServing, String completeness) {}

    /** {@code consumedKcal} es un mínimo si {@code consumedComplete} es false (hay registros sin datos de energía). */
    public record Dinner(LocalDate date, int entries, BigDecimal consumedKcal, boolean consumedComplete, Integer targetKcal,
                         BigDecimal remainingKcal, String note, List<Suggestion> suggestions) {}

    @Inject
    DiaryService diary;

    @Inject
    NutritionGoalService goals;

    @Inject
    RecipeService recipes;

    @Inject
    CurrentUser user;

    @GET
    public Dinner dinner(@QueryParam("date") String date) {
        LocalDate d;
        try {
            d = date == null || date.isBlank() ? LocalDate.now() : LocalDate.parse(date);
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("Fecha no válida (use AAAA-MM-DD).");
        }
        DiaryDto day = diary.day(user.id(), d);
        var kcal = day.totals().nutrients().get("energyKcal");
        boolean empty = day.entries().isEmpty();
        BigDecimal consumed = empty ? BigDecimal.ZERO : kcal.value();
        boolean complete = empty || (kcal.value() != null && kcal.complete());
        Integer target = goals.targetKcal(user.id());
        if (target == null) {
            return new Dinner(d, day.entries().size(), consumed, complete, null, null,
                    "Rellena tu perfil nutricional para que pueda sugerirte una cena según tu objetivo.", List.of());
        }
        if (consumed == null) {
            return new Dinner(d, day.entries().size(), null, false, target, null,
                    "Lo registrado hoy no tiene datos de energía: no puedo calcular lo que queda sin inventarlo.", List.of());
        }
        BigDecimal remaining = BigDecimal.valueOf(target).subtract(consumed);
        List<RecipeDto.Summary> own = recipes.list(user.id()).stream().filter(r -> r.energyKcalPerServing() != null).toList();
        List<RecipeDto.Summary> fit = own.stream().filter(r -> remaining.signum() > 0
                && r.energyKcalPerServing().compareTo(remaining.multiply(new BigDecimal("1.1"))) <= 0)
                .sorted(Comparator.comparing((RecipeDto.Summary r) -> r.energyKcalPerServing().subtract(remaining).abs())).limit(3).toList();
        String note = remaining.signum() <= 0
                ? "Hoy ya has llegado a tu orientación. Si te apetece cenar, estas son las opciones más ligeras de tus recetas."
                : fit.isEmpty() ? "Ninguna de tus recetas cabe en lo que queda; guarda alguna receta más ligera o apunta una cena a mano."
                : "Lo que queda de tu objetivo orientativo, y recetas tuyas que encajan.";
        if (!complete) note += " Ojo: hay registros sin datos de energía, así que lo consumido es al menos esa cifra.";
        List<RecipeDto.Summary> chosen = fit.isEmpty() && !own.isEmpty() && remaining.signum() <= 0
                ? own.stream().sorted(Comparator.comparing(RecipeDto.Summary::energyKcalPerServing)).limit(3).toList() : fit;
        return new Dinner(d, day.entries().size(), consumed, complete, target, remaining, note,
                chosen.stream().map(r -> new Suggestion(r.id(), r.title(), r.energyKcalPerServing(), r.completeness())).toList());
    }
}
