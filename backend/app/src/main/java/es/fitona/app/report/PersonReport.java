package es.fitona.app.report;

import es.fitona.app.goal.NutritionTargetsResource;
import es.fitona.app.health.HealthResource;
import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import es.fitona.app.security.CurrentUser;
import jakarta.inject.Inject;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;

/**
 * «Cómo he estado»: resumen de la persona en un periodo, con los apartados que ella elige, para leerlo o llevarlo a una consulta. Cuenta lo apuntado
 * y lo compara con referencias generales; no diagnostica ni deduce carencias. El dinero nunca entra.
 */
@Path("/api/v1/report")
@Produces(MediaType.APPLICATION_JSON)
public class PersonReport {

    private static final Locale ES = Locale.of("es", "ES");
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("d MMM yyyy", ES);
    private static final Map<String, String> FLOW = Map.of("NONE", "sin sangrado", "SPOTTING", "manchado", "LIGHT", "poco sangrado", "MEDIUM", "sangrado medio", "HEAVY", "mucho sangrado");
    private static final Map<String, String> MEASURE = Map.of("WEIGHT", "Peso", "TEMPERATURE", "Temperatura", "HEART_RATE", "Pulso", "BLOOD_PRESSURE", "Tensión", "CUSTOM", "Otra");
    private static final Map<String, String> SPORT = Map.of("RUN", "Carrera", "STRENGTH", "Fuerza", "BACHATA", "Bachata", "WALK", "Caminar", "CUSTOM", "Otro");

    public record Report(String text) {}

    private record Mood(LocalDate date, Integer general, Integer mood, Integer energy, Integer stress, String note) {}

    private record FoodDay(LocalDate date, boolean complete, Double kcal, Double protein, Double carbs, Double fat, Double fiber, Double salt) {}

    @Inject
    Db db;

    @Inject
    CurrentUser user;

    @Inject
    HealthResource health;

    @Inject
    NutritionTargetsResource targets;

    @GET
    public Report report(@QueryParam("from") String from, @QueryParam("to") String to, @QueryParam("include") String include) {
        LocalDate t = date(to, LocalDate.now());
        LocalDate f = date(from, t.minusDays(29));
        if (f.isAfter(t) || f.plusDays(366).isBefore(t)) throw new IllegalArgumentException("El intervalo debe ir de 1 a 366 días.");
        Set<String> parts = Set.copyOf(Arrays.asList((include == null || include.isBlank() ? "health,cycle,food,sport,work,care" : include).split(",")));
        StringBuilder sb = new StringBuilder("Cómo he estado\nDel " + f.format(DAY) + " al " + t.format(DAY) + "\n");
        sb.append("Son datos que he apuntado yo en FITona: no son mediciones clínicas ni un diagnóstico.\n");
        if (parts.contains("health")) health(sb, f, t);
        if (parts.contains("cycle")) cycle(sb, f, t);
        if (parts.contains("food")) food(sb, f, t);
        if (parts.contains("sport")) sport(sb, f, t);
        if (parts.contains("work")) work(sb, f, t);
        if (parts.contains("care")) care(sb, f, t);
        return new Report(sb.toString());
    }

    private void health(StringBuilder sb, LocalDate f, LocalDate t) {
        List<Mood> ds = q("SELECT LOG_DATE, GENERAL, MOOD, ENERGY, STRESS, NOTE FROM HEALTH_DAILY WHERE USER_ID = ? AND LOG_DATE BETWEEN ? AND ? ORDER BY LOG_DATE", f, t,
                rs -> new Mood(d(rs, 1), i(rs, 2), i(rs, 3), i(rs, 4), i(rs, 5), rs.getString(6)));
        title(sb, "Cómo me he sentido");
        List<String> out = new ArrayList<>();
        score(out, "Cómo me encontraba", ds, Mood::general);
        score(out, "Ánimo", ds, Mood::mood);
        score(out, "Energía", ds, Mood::energy);
        score(out, "Estrés", ds, Mood::stress);
        ds.stream().filter(x -> text(x.note())).forEach(x -> out.add(x.date().format(DAY) + ": " + x.note().strip()));
        list(sb, out, "Sin apuntar.");

        title(sb, "Sueño");
        List<HealthResource.Sleep> sl = health.sleep(f.toString(), t.toString());
        out.clear();
        if (!sl.isEmpty()) {
            double hours = sl.stream().mapToInt(HealthResource.Sleep::minutes).average().orElse(0) / 60;
            out.add("Media: " + n(hours) + " h en " + count(sl.size(), "noche", "noches") + ". La recomendación general para personas adultas es de 7 h o más (AASM y SRS, 2015)" + (hours < 7 ? ": en este periodo quedo por debajo." : "."));
            out.add("Hora habitual de acostarme: " + clock(sl.stream().map(HealthResource.Sleep::bed).toList()) + "; de levantarme: " + clock(sl.stream().map(HealthResource.Sleep::wake).toList()));
            avg(sl, HealthResource.Sleep::quality).ifPresent(v -> out.add("Calidad: " + n(v) + " de 5"));
            avg(sl, HealthResource.Sleep::awakenings).ifPresent(v -> out.add("Despertares por noche: " + n(v)));
        }
        list(sb, out, "Sin noches apuntadas.");

        title(sb, "Síntomas");
        list(sb, health.symptomSummary(f.toString(), t.toString()).stream().map(s -> s.name() + ": " + count(s.entries(), "vez", "veces") + " en " + count(s.days(), "día", "días") + ", intensidad media " + n(s.avgIntensity()) + " de 10").toList(), "Sin síntomas apuntados.");
        list(sb, health.coincidences(f, t), null);

        title(sb, "Medicación");
        Map<String, int[]> taken = new LinkedHashMap<>();
        q("SELECT MED_ID, SUM(CASE WHEN STATUS = 'TAKEN' THEN 1 ELSE 0 END), SUM(CASE WHEN STATUS = 'MISSED' THEN 1 ELSE 0 END) FROM HEALTH_INTAKES WHERE USER_ID = ? AND INTAKE_DATE BETWEEN ? AND ? GROUP BY MED_ID", f, t,
                rs -> taken.put(Ids.fromRaw(rs.getBytes(1)).toString(), new int[] {rs.getInt(2), rs.getInt(3)}));
        list(sb, health.meds("all").stream().filter(m -> m.active() && (m.startDate() == null || !m.startDate().isAfter(t)) && (m.endDate() == null || !m.endDate().isBefore(f)) || taken.containsKey(m.id().toString())).map(m -> {
            int[] c = taken.getOrDefault(m.id().toString(), new int[2]);
            return join(", ", m.name(), m.dose(), m.frequency()) + ": " + count(c[0], "toma marcada", "tomas marcadas") + (c[1] == 0 ? "" : " y " + c[1] + " sin tomar") + (text(m.reason()) ? ". Para: " + m.reason() : "");
        }).toList(), "Sin medicación apuntada.");

        title(sb, "Medidas");
        Map<String, List<HealthResource.Measure>> kinds = new LinkedHashMap<>();
        for (HealthResource.Measure m : health.measures(null, f.toString(), t.toString())) kinds.computeIfAbsent((text(m.label()) ? m.label() : MEASURE.get(m.kind())) + "|" + m.unit(), k -> new ArrayList<>()).add(m);
        list(sb, kinds.entrySet().stream().map(e -> measure(e.getKey().substring(0, e.getKey().lastIndexOf('|')), e.getValue())).toList(), "Sin medidas.");

        title(sb, "Citas médicas");
        list(sb, q("SELECT APPT_DATE, SPECIALTY, REASON, QUESTIONS, RESULT, NEXT_REVIEW FROM HEALTH_APPTS WHERE USER_ID = ? AND APPT_DATE BETWEEN ? AND ? ORDER BY APPT_DATE", f, t,
                rs -> d(rs, 1).format(DAY) + ", " + rs.getString(2) + tail(". Motivo: ", rs.getString(3)) + tail(". Preguntas: ", rs.getString(4)) + tail(". Resultado: ", rs.getString(5))
                        + (d(rs, 6) == null ? "" : ". Próxima revisión: " + d(rs, 6).format(DAY))), "Sin citas en este periodo.");
        List<String> history = db.query("SELECT TITLE, DETAIL FROM HEALTH_RECORDS WHERE USER_ID = ? AND KIND <> 'NOTE' ORDER BY REC_DATE DESC", ps -> ps.setBytes(1, Ids.toRaw(user.id())), rs -> rs.getString(1) + tail(": ", rs.getString(2)));
        if (!history.isEmpty()) {
            title(sb, "Historial que tengo apuntado");
            list(sb, history, null);
        }
    }

    private void cycle(StringBuilder sb, LocalDate f, LocalDate t) {
        HealthResource.Cycle c = health.cycle();
        if (!c.enabled()) return;
        title(sb, "Ciclo");
        List<String> out = new ArrayList<>();
        List<HealthResource.Period> all = c.periods();
        all.stream().filter(p -> !p.start().isAfter(t) && !(p.end() == null ? p.start() : p.end()).isBefore(f)).forEach(p -> out.add("Regla del " + p.start().format(DAY) + (p.end() == null ? "" : " al " + p.end().format(DAY)) + tail(". ", p.note())));
        List<Long> lengths = new ArrayList<>();
        for (int k = 0; k + 1 < Math.min(all.size(), 7); k++) lengths.add(ChronoUnit.DAYS.between(all.get(k + 1).start(), all.get(k).start()));
        if (lengths.size() >= 2) out.add("Duración de mis últimos ciclos: entre " + lengths.stream().min(Long::compare).get() + " y " + lengths.stream().max(Long::compare).get() + " días");
        health.cycleDays(f, t).reversed().stream().filter(x -> !"NONE".equals(x.flow()) || text(x.note())).forEach(x -> out.add(x.date().format(DAY) + ": " + join(". ", x.flow() == null ? null : FLOW.get(x.flow()), x.note())));
        list(sb, out, "Sin datos del ciclo en este periodo.");
    }

    private void food(StringBuilder sb, LocalDate f, LocalDate t) {
        List<FoodDay> ds = q("SELECT e.EATEN_ON, SUM(CASE WHEN i.ENERGY_KCAL IS NULL THEN 1 ELSE 0 END), SUM(i.ENERGY_KCAL), SUM(i.PROTEIN_G), SUM(i.CARBS_G), SUM(i.FAT_G), SUM(i.FIBER_G), SUM(i.SALT_G) "
                + "FROM FOOD_LOG_ENTRIES e JOIN FOOD_LOG_ITEMS i ON i.ENTRY_ID = e.ID WHERE e.USER_ID = ? AND e.EATEN_ON BETWEEN ? AND ? AND e.DELETED_AT IS NULL GROUP BY e.EATEN_ON", f, t,
                rs -> new FoodDay(d(rs, 1), rs.getInt(2) == 0, dbl(rs, 3), dbl(rs, 4), dbl(rs, 5), dbl(rs, 6), dbl(rs, 7), dbl(rs, 8)));
        title(sb, "Alimentación");
        List<String> out = new ArrayList<>();
        if (!ds.isEmpty()) {
            var goal = targets.get().effective();
            out.add(count(ds.size(), "día con comida apuntada", "días con comida apuntada") + ". Las medias son de lo apuntado: si falta algo, se come más de lo que dicen");
            mean(out, "Energía", "kcal", ds, FoodDay::kcal, goal.kcal());
            mean(out, "Proteína", "g", ds, FoodDay::protein, goal.proteinG());
            mean(out, "Hidratos", "g", ds, FoodDay::carbs, goal.carbsG());
            mean(out, "Grasa", "g", ds, FoodDay::fat, goal.fatG());
            mean(out, "Fibra", "g", ds, FoodDay::fiber, null);
            mean(out, "Sal", "g", ds, FoodDay::salt, null);
            long partial = ds.stream().filter(x -> !x.complete()).count();
            if (partial > 0) out.add("En " + count((int) partial, "día hay", "días hay") + " algún alimento sin datos de energía");
            List<String> groups = q("SELECT c.NAME_ES, COUNT(DISTINCT e.EATEN_ON) FROM FOOD_LOG_ENTRIES e JOIN FOOD_LOG_ITEMS i ON i.ENTRY_ID = e.ID LEFT JOIN RECIPE_INGREDIENTS g ON g.RECIPE_VERSION_ID = i.RECIPE_VERSION_ID "
                    + "JOIN FOOD_VARIANTS v ON v.ID = COALESCE(i.VARIANT_ID, g.VARIANT_ID) JOIN FOODS fo ON fo.ID = v.FOOD_ID JOIN FOOD_CATEGORIES c ON c.ID = fo.CATEGORY_ID WHERE e.USER_ID = ? AND e.EATEN_ON BETWEEN ? AND ? "
                    + "AND e.DELETED_AT IS NULL AND c.CODE IN ('FRUTAS','VERDURAS_Y_HORTALIZAS','LEGUMBRES','PESCADOS_Y_MARISCOS','VACUNO_Y_OTRAS_CARNES','HUEVOS') GROUP BY c.NAME_ES ORDER BY COUNT(DISTINCT e.EATEN_ON) DESC", f, t,
                    rs -> rs.getString(1).toLowerCase(ES) + " " + rs.getInt(2));
            if (!groups.isEmpty()) out.add("Días en los que aparece cada grupo: " + String.join(", ", groups));
            out.add("Hierro, calcio y vitaminas: FITona no tiene esos datos y no puede decir si faltan; se ve con una analítica");
        }
        list(sb, out, "Sin comidas apuntadas.");
    }

    private void sport(StringBuilder sb, LocalDate f, LocalDate t) {
        title(sb, "Movimiento");
        list(sb, q("SELECT TYPE, LABEL, COUNT(*), SUM(DURATION_MIN), SUM(DISTANCE_KM), AVG(RPE) FROM SPORT_SESSIONS WHERE USER_ID = ? AND SESSION_DATE BETWEEN ? AND ? AND STATUS = 'DONE' GROUP BY TYPE, LABEL ORDER BY COUNT(*) DESC", f, t,
                rs -> (text(rs.getString(2)) ? rs.getString(2) : SPORT.get(rs.getString(1))) + ": " + count(rs.getInt(3), "sesión", "sesiones") + (dbl(rs, 4) == null ? "" : ", " + n(dbl(rs, 4) / 60) + " h") + (dbl(rs, 5) == null ? "" : ", " + n(dbl(rs, 5)) + " km")
                        + (dbl(rs, 6) == null ? "" : ", esfuerzo medio " + n(dbl(rs, 6)) + " de 10")), "Sin sesiones apuntadas.");
    }

    private void work(StringBuilder sb, LocalDate f, LocalDate t) {
        title(sb, "Trabajo");
        List<String> out = new ArrayList<>();
        int done = one("SELECT COUNT(*) FROM WORK_TASKS WHERE USER_ID = ? AND COMPLETED_ON BETWEEN ? AND ? AND STATUS = 'DONE'", f, t), met = one("SELECT COUNT(*) FROM WORK_MEETINGS WHERE USER_ID = ? AND MEET_DATE BETWEEN ? AND ?", f, t);
        if (done + met > 0) out.add(count(done, "tarea terminada", "tareas terminadas") + " y " + count(met, "reunión", "reuniones"));
        out.addAll(q("SELECT ENTRY_DATE, TITLE, BODY FROM WORK_ENTRIES WHERE USER_ID = ? AND ENTRY_DATE BETWEEN ? AND ? ORDER BY ENTRY_DATE", f, t, rs -> {
            String body = rs.getString(3) == null ? "" : rs.getString(3).strip().replaceAll("\\s+", " ");
            return d(rs, 1).format(DAY) + ": " + join(". ", rs.getString(2), body.length() > 300 ? body.substring(0, 300) + "…" : body);
        }));
        list(sb, out, "Sin nada apuntado.");
    }

    private void care(StringBuilder sb, LocalDate f, LocalDate t) {
        title(sb, "Cuidado personal");
        List<String> out = new ArrayList<>(q("SELECT ROUTINE_NAME, COUNT(*) FROM CARE_LOGS WHERE USER_ID = ? AND LOG_DATE BETWEEN ? AND ? AND STATUS <> 'SKIPPED' GROUP BY ROUTINE_NAME ORDER BY COUNT(*) DESC", f, t,
                rs -> (text(rs.getString(1)) ? rs.getString(1) : "Rutina") + ": " + count(rs.getInt(2), "vez", "veces")));
        out.addAll(q("SELECT LOG_DATE, NOTE FROM CARE_SKIN WHERE USER_ID = ? AND LOG_DATE BETWEEN ? AND ? AND NOTE IS NOT NULL ORDER BY LOG_DATE", f, t, rs -> "Piel, " + d(rs, 1).format(DAY) + ": " + rs.getString(2)));
        list(sb, out, "Sin rutinas apuntadas.");
    }

    // ---------------- texto y cuentas ----------------

    private static void title(StringBuilder sb, String s) { sb.append("\n").append(s.toUpperCase(ES)).append("\n"); }

    private static void list(StringBuilder sb, List<String> items, String empty) {
        if (items.isEmpty() && empty != null) sb.append("- ").append(empty).append("\n");
        for (String s : items) sb.append("- ").append(s).append("\n");
    }

    private static <T> java.util.OptionalDouble avg(List<T> xs, Function<T, Integer> get) { return xs.stream().map(get).filter(Objects::nonNull).mapToInt(x -> x).average(); }

    private static void score(List<String> out, String name, List<Mood> ds, Function<Mood, Integer> get) {
        long days = ds.stream().map(get).filter(Objects::nonNull).count();
        avg(ds, get).ifPresent(v -> out.add(name + ": " + n(v) + " de 5 (" + count((int) days, "día", "días") + ")"));
    }

    private static void mean(List<String> out, String name, String unit, List<FoodDay> ds, Function<FoodDay, Double> get, Integer goal) {
        ds.stream().map(get).filter(Objects::nonNull).mapToDouble(x -> x).average()
                .ifPresent(v -> out.add(name + ": " + (unit.equals("kcal") ? Math.round(v) : n(v)) + " " + unit + " al día" + (goal == null ? "" : " (mi objetivo: " + goal + ")")));
    }

    /** De más reciente a más antigua. */
    private static String measure(String name, List<HealthResource.Measure> ms) {
        HealthResource.Measure last = ms.get(0), first = ms.get(ms.size() - 1);
        if (ms.size() == 1) return name + ": " + value(last) + " (" + last.date().format(DAY) + ")";
        double lo = ms.stream().mapToDouble(m -> m.value().doubleValue()).min().orElse(0), hi = ms.stream().mapToDouble(m -> m.value().doubleValue()).max().orElse(0);
        String second = last.value2() == null ? "" : ", media " + Math.round(ms.stream().mapToDouble(m -> m.value().doubleValue()).average().orElse(0)) + "/" + Math.round(ms.stream().filter(m -> m.value2() != null).mapToDouble(m -> m.value2().doubleValue()).average().orElse(0));
        return name + ": de " + value(first) + " (" + first.date().format(DAY) + ") a " + value(last) + " (" + last.date().format(DAY) + ")" + (second.isEmpty() ? ", entre " + n(lo) + " y " + n(hi) : second) + ", " + ms.size() + " medidas";
    }

    private static String value(HealthResource.Measure m) { return n(m.value().doubleValue()) + (m.value2() == null ? "" : "/" + n(m.value2().doubleValue())) + " " + m.unit(); }

    /** Media de horas del reloj: 23:30 y 00:30 dan 00:00, no el mediodía. */
    static String clock(List<String> times) {
        double x = 0, y = 0;
        for (String s : times) {
            double a = (Integer.parseInt(s.substring(0, 2)) * 60 + Integer.parseInt(s.substring(3, 5))) * Math.PI / 720;
            x += Math.cos(a);
            y += Math.sin(a);
        }
        int m = Math.floorMod((int) Math.round(Math.atan2(y, x) * 720 / Math.PI), 1440);
        return "%02d:%02d".formatted(m / 60, m % 60);
    }

    private static String n(double v) { double r = Math.round(v * 10) / 10.0; return String.format(ES, r == Math.rint(r) ? "%.0f" : "%.1f", r); }

    private static String count(int n, String one, String many) { return n + " " + (n == 1 ? one : many); }

    private static boolean text(String s) { return s != null && !s.isBlank(); }

    private static String tail(String before, String s) { return text(s) ? before + s.strip() : ""; }

    private static String join(String sep, String... parts) { return String.join(sep, Arrays.stream(parts).filter(PersonReport::text).toList()); }

    private <T> List<T> q(String sql, LocalDate f, LocalDate t, Db.Mapper<T> map) {
        return db.query(sql, ps -> { ps.setBytes(1, Ids.toRaw(user.id())); ps.setObject(2, f); ps.setObject(3, t); }, map);
    }

    private int one(String sql, LocalDate f, LocalDate t) { return q(sql, f, t, rs -> rs.getInt(1)).get(0); }

    private static LocalDate d(ResultSet rs, int k) throws SQLException { return rs.getObject(k, LocalDate.class); }

    private static Integer i(ResultSet rs, int k) throws SQLException { int v = rs.getInt(k); return rs.wasNull() ? null : v; }

    private static Double dbl(ResultSet rs, int k) throws SQLException { BigDecimal v = rs.getBigDecimal(k); return v == null ? null : v.doubleValue(); }

    private static LocalDate date(String s, LocalDate def) {
        try { return s == null || s.isBlank() ? def : LocalDate.parse(s); } catch (DateTimeParseException e) { throw new IllegalArgumentException("Fecha no válida (use AAAA-MM-DD)."); }
    }
}
