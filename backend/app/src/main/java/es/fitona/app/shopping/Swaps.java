package es.fitona.app.shopping;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Cambios posibles entre alimentos del catálogo que se usan igual. Ninguno es «mejor» en general: solo se propone si encaja con lo que la persona
 * ha registrado y si las cifras del catálogo lo confirman. No se añaden cambios que introduzcan un alérgeno nuevo (p. ej. maíz por avena).
 */
final class Swaps {

    enum Goal { FIBER, SAT_FAT, SALT, VARIETY_FIBER, VARIETY }

    record Swap(Goal goal, String from, String to) {}

    /** Por 1000 kcal de lo registrado; null si faltan datos para saberlo. */
    record Diet(Double fiberG, Double satFatG, Double saltG) {}

    record Nutrients(Double fiberG, Double satFatG, Double saltG) {}

    // 25 g de fibra al día (EFSA 2010), menos del 10 % de la energía en grasa saturada y menos de 5 g de sal al día (OMS, dieta sana),
    // repartidos sobre 2000 kcal: así un día a medio apuntar no parece bajo en fibra.
    static final double FIBER = 12.5;
    static final double SAT_FAT = 1000 * 0.10 / 9;
    static final double SALT = 2.5;

    static final List<Swap> ALL = List.of(
            new Swap(Goal.FIBER, "Arroz blanco (cocido)", "Arroz integral (cocido)"), new Swap(Goal.FIBER, "Arroz blanco (crudo)", "Arroz integral (crudo)"),
            new Swap(Goal.FIBER, "Arroz basmati", "Arroz integral (crudo)"), new Swap(Goal.FIBER, "Arroz precocido para microondas", "Arroz integral (cocido)"),
            new Swap(Goal.FIBER, "Macarrones (cocidos)", "Pasta integral (cocida)"), new Swap(Goal.FIBER, "Macarrones (secos)", "Pasta integral (seca)"),
            new Swap(Goal.FIBER, "Espaguetis (cocidos)", "Pasta integral (cocida)"), new Swap(Goal.FIBER, "Espaguetis (secos)", "Pasta integral (seca)"),
            new Swap(Goal.FIBER, "Fideos", "Pasta integral (seca)"), new Swap(Goal.FIBER, "Pan blanco", "Pan integral"), new Swap(Goal.FIBER, "Mollete", "Pan integral"),
            new Swap(Goal.FIBER, "Pan de molde blanco", "Pan de molde integral"), new Swap(Goal.FIBER, "Harina de trigo", "Harina integral"),
            new Swap(Goal.FIBER, "Cereales de chocolate", "Cereales integrales"), new Swap(Goal.FIBER, "Cuscús (cocido)", "Quinoa (cocida)"),
            new Swap(Goal.SAT_FAT, "Mantequilla", "Aceite de oliva virgen extra"), new Swap(Goal.SAT_FAT, "Aceite de coco", "Aceite de oliva virgen extra"),
            new Swap(Goal.SAT_FAT, "Leche entera", "Leche semidesnatada"), new Swap(Goal.SAT_FAT, "Queso curado", "Queso fresco de Burgos"),
            new Swap(Goal.SAT_FAT, "Queso manchego", "Queso fresco de Burgos"), new Swap(Goal.SAT_FAT, "Queso semicurado", "Queso fresco de Burgos"),
            new Swap(Goal.SAT_FAT, "Yogur griego", "Yogur natural"), new Swap(Goal.SAT_FAT, "Queso crema", "Queso crema light"),
            new Swap(Goal.SAT_FAT, "Carne picada de vacuno", "Carne picada de pavo"), new Swap(Goal.SAT_FAT, "Carne picada mixta", "Carne picada de pavo"),
            new Swap(Goal.SAT_FAT, "Hamburguesa de vacuno", "Hamburguesa de pollo"), new Swap(Goal.SAT_FAT, "Bacon", "Jamón cocido"),
            new Swap(Goal.SAT_FAT, "Chorizo curado", "Lomo embuchado"), new Swap(Goal.SAT_FAT, "Salchichón", "Lomo embuchado"),
            new Swap(Goal.SALT, "Jamón serrano", "Jamón cocido"), new Swap(Goal.SALT, "Jamón ibérico", "Jamón cocido"),
            new Swap(Goal.SALT, "Lomo embuchado", "Pechuga de pavo en lonchas"), new Swap(Goal.SALT, "Queso feta", "Queso fresco de Burgos"),
            new Swap(Goal.SALT, "Queso en lonchas", "Mozzarella fresca"), new Swap(Goal.SALT, "Tomate frito", "Tomate triturado"),
            new Swap(Goal.VARIETY_FIBER, "Arroz integral (cocido)", "Arroz blanco (cocido)"), new Swap(Goal.VARIETY_FIBER, "Arroz integral (crudo)", "Arroz blanco (crudo)"),
            new Swap(Goal.VARIETY_FIBER, "Pasta integral (cocida)", "Espaguetis (cocidos)"), new Swap(Goal.VARIETY_FIBER, "Pasta integral (seca)", "Espaguetis (secos)"),
            new Swap(Goal.VARIETY_FIBER, "Pan integral", "Pan blanco"), new Swap(Goal.VARIETY_FIBER, "Pan de molde integral", "Pan de molde blanco"),
            new Swap(Goal.VARIETY, "Lentejas cocidas", "Garbanzos cocidos"), new Swap(Goal.VARIETY, "Lentejas secas", "Garbanzos secos"),
            new Swap(Goal.VARIETY, "Garbanzos cocidos", "Lentejas cocidas"), new Swap(Goal.VARIETY, "Garbanzos secos", "Lentejas secas"),
            new Swap(Goal.VARIETY, "Alubias blancas cocidas", "Lentejas cocidas"), new Swap(Goal.VARIETY, "Alubias blancas secas", "Lentejas secas"));

    private Swaps() {}

    /** «Arroz blanco (cocido)» y «Arroz blanco (crudo)» son lo mismo en la tienda. */
    static String shopName(String catalogName) { return catalogName.replaceFirst("\\s*\\((cocid|crud|sec|escurrid|cocinad)[oa]s?\\)$", ""); }

    /** Motivo del cambio con sus cifras, o null si no encaja con lo que come o el catálogo no lo respalda. */
    static String reason(Swap s, Diet d, Map<String, Nutrients> catalog, Set<String> eatenShopNames) {
        if (eatenShopNames.contains(shopName(s.to()))) return null; // ya lo alterna
        Nutrients a = catalog.get(s.from());
        Nutrients b = catalog.get(s.to());
        if (b == null || a == null) return null;
        return switch (s.goal()) {
            case FIBER -> d.fiberG() == null || d.fiberG() >= FIBER || a.fiberG() == null || b.fiberG() == null || b.fiberG() <= a.fiberG() ? null
                    : "Suma fibra: %s g por 100 g, frente a %s. Ahora comes unos %s g por cada 1000 kcal y la orientación es %s.".formatted(n(b.fiberG()), n(a.fiberG()), n(d.fiberG()), n(FIBER));
            case SAT_FAT -> d.satFatG() == null || d.satFatG() <= SAT_FAT || a.satFatG() == null || b.satFatG() == null || b.satFatG() >= a.satFatG() ? null
                    : "Lleva menos grasa saturada: %s g por 100 g, frente a %s. Ahora supone el %s %% de tu energía y la orientación es menos del 10 %%.".formatted(n(b.satFatG()), n(a.satFatG()), Math.round(d.satFatG() * 9 / 10));
            case SALT -> d.saltG() == null || d.saltG() <= SALT || a.saltG() == null || b.saltG() == null || b.saltG() >= a.saltG() ? null
                    : "Lleva menos sal: %s g por 100 g, frente a %s. Ahora comes unos %s g por cada 1000 kcal y la orientación es %s.".formatted(n(b.saltG()), n(a.saltG()), n(d.saltG()), n(SALT));
            case VARIETY_FIBER -> d.fiberG() == null || d.fiberG() < FIBER ? null : "Vas bien de fibra: puedes alternarlos si te apetece variar.";
            case VARIETY -> "Para variar: en este tiempo solo has apuntado una.";
        };
    }

    private static String n(double v) { return String.format(Locale.of("es", "ES"), v == Math.rint(v) ? "%.0f" : "%.1f", v); }
}
