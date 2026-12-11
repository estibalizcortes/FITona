package es.fitona.app.diary;

import es.fitona.app.api.DiaryDto;
import es.fitona.app.api.FoodDto;
import es.fitona.app.api.RecipeDto;
import es.fitona.app.catalog.FoodService;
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

    public record IdeaItem(long variantId, String name, int grams) {}

    /** Combinación sencilla del catálogo con cantidades típicas (ESTIMADAS: la persona las revisa y confirma al registrar). */
    public record Idea(String title, int kcal, List<IdeaItem> items) {}

    private record Part(String food, int grams) {}

    private record Combo(String title, List<Part> parts) {}

    // Cantidades orientativas de una ración normal de adulta; los nombres son los del catálogo. Si falta un alimento, la idea se omite.
    private static final List<Combo> COMBOS = List.of(
            new Combo("Tortilla de dos huevos con ensalada y pan", List.of(new Part("Huevo de gallina", 120), new Part("Lechuga", 60),
                    new Part("Tomate", 100), new Part("Aceite de oliva virgen extra", 8), new Part("Pan integral", 40))),
            new Combo("Pollo a la plancha con arroz y brócoli", List.of(new Part("Pechuga de pollo (cocinada)", 120),
                    new Part("Arroz blanco (cocido)", 150), new Part("Brócoli", 100), new Part("Aceite de oliva virgen extra", 8))),
            new Combo("Merluza con patata cocida y ensalada", List.of(new Part("Merluza", 150), new Part("Patata (cocida)", 150),
                    new Part("Lechuga", 60), new Part("Tomate", 80), new Part("Aceite de oliva virgen extra", 8))),
            new Combo("Salmón con arroz integral y espinacas", List.of(new Part("Salmón", 120), new Part("Arroz integral (cocido)", 120),
                    new Part("Espinacas", 100))),
            new Combo("Lentejas con zanahoria y pan", List.of(new Part("Lentejas cocidas", 200), new Part("Zanahoria", 60),
                    new Part("Pan integral", 40))),
            new Combo("Ensalada de atún con pan", List.of(new Part("Atún al natural (escurrido)", 80), new Part("Lechuga", 60),
                    new Part("Tomate", 100), new Part("Pan integral", 50), new Part("Aceite de oliva virgen extra", 8))),
            new Combo("Macarrones con atún y tomate", List.of(new Part("Macarrones (cocidos)", 180),
                    new Part("Atún al natural (escurrido)", 60), new Part("Tomate", 100))),
            new Combo("Yogur proteico con plátano y avena", List.of(new Part("Yogur alto en proteínas", 150), new Part("Plátano", 100),
                    new Part("Copos de avena", 30))),
            new Combo("Revuelto de champiñones y jamón con pan", List.of(new Part("Huevo de gallina", 120), new Part("Champiñones", 100),
                    new Part("Jamón cocido", 40), new Part("Pan integral", 40))),
            new Combo("Garbanzos con espinacas y huevo cocido", List.of(new Part("Garbanzos cocidos", 200), new Part("Espinacas", 100),
                    new Part("Huevo cocido", 60))));

    /** {@code consumedKcal} es un mínimo si {@code consumedComplete} es false (hay registros sin datos de energía). */
    public record Dinner(LocalDate date, int entries, BigDecimal consumedKcal, boolean consumedComplete, Integer targetKcal,
                         BigDecimal remainingKcal, String note, List<Suggestion> suggestions, List<Idea> ideas) {}

    @Inject
    DiaryService diary;

    @Inject
    FoodService foods;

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
                    "Rellena tu perfil nutricional para que pueda sugerirte una cena según tu objetivo.", List.of(), List.of());
        }
        if (consumed == null) {
            return new Dinner(d, day.entries().size(), null, false, target, null,
                    "Lo registrado hoy no tiene datos de energía: no puedo calcular lo que queda sin inventarlo.", List.of(), List.of());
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
                chosen.stream().map(r -> new Suggestion(r.id(), r.title(), r.energyKcalPerServing(), r.completeness())).toList(),
                ideas(remaining));
    }

    /** Ideas con el catálogo (no dependen de las recetas propias): las que caben en lo que queda o, si no queda, las más ligeras. */
    private List<Idea> ideas(BigDecimal remaining) {
        List<Idea> all = COMBOS.stream().map(this::resolve).filter(java.util.Objects::nonNull).toList();
        double left = remaining.doubleValue();
        List<Idea> fit = all.stream().filter(i -> left > 0 && i.kcal() <= left * 1.1)
                .sorted(Comparator.comparingDouble(i -> Math.abs(i.kcal() - left))).limit(4).toList();
        return !fit.isEmpty() ? fit : all.stream().sorted(Comparator.comparingInt(Idea::kcal)).limit(3).toList();
    }

    private Idea resolve(Combo c) {
        List<IdeaItem> items = new java.util.ArrayList<>();
        double kcal = 0;
        for (Part p : c.parts()) {
            FoodDto f = foods.search(user.id(), p.food(), 10, null).stream()
                    .filter(x -> x.hasNutrients() && x.per100() != null && x.per100().energyKcal() != null
                            && (p.food().equalsIgnoreCase(x.name()) || p.food().equalsIgnoreCase(x.displayName()))).findFirst().orElse(null);
            if (f == null) return null; // sin el alimento o sin su energía no se inventa nada
            kcal += f.per100().energyKcal().doubleValue() * p.grams() / 100.0;
            items.add(new IdeaItem(f.variantId(), f.displayName(), p.grams()));
        }
        return new Idea(c.title(), (int) Math.round(kcal), items);
    }
}
