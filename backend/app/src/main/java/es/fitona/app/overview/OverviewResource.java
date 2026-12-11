package es.fitona.app.overview;

import es.fitona.app.api.FoodDto;
import es.fitona.app.catalog.FoodService;
import es.fitona.app.goal.NutritionGoalService;
import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import es.fitona.app.recipes.RecipeService;
import es.fitona.app.security.CurrentUser;
import jakarta.inject.Inject;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Vistas transversales de solo lectura: resumen de cada módulo, búsqueda global y calendario general. Cada consulta filtra por la
 * persona autenticada; el texto buscado nunca sale del servidor ni va a ningún servicio externo. Los elementos del calendario
 * conservan su módulo de origen (no se duplican registros).
 */
@Path("/api/v1")
@Produces(MediaType.APPLICATION_JSON)
public class OverviewResource {

    public record Summary(Food food, Work work, Health health, Money money, Sport sport, Care care) {}

    public record Food(BigDecimal kcal, Integer targetKcal, int entries) {}

    public record Work(int dueTasks, int blocked, int meetingsToday) {}

    public record Health(Integer general, Integer mood, int activeMeds) {}

    public record Money(BigDecimal expense, BigDecimal income, BigDecimal budget) {}

    public record Sport(int weekSessions, int weekMinutes, LocalDate nextPlanned) {}

    public record Care(String am, String pm) {}

    public record Hit(String module, String kind, String title, String subtitle, LocalDate date, String route) {}

    public record Item(String module, String kind, LocalDate date, String time, String title, String route) {}

    @Inject
    Db db;

    @Inject
    CurrentUser user;

    @Inject
    NutritionGoalService goals;

    @Inject
    FoodService foods;

    @Inject
    RecipeService recipes;

    @GET
    @Path("/overview")
    public Summary overview(@QueryParam("date") String date) {
        LocalDate d = date(date, LocalDate.now());
        UUID u = user.id();
        BigDecimal kcal = db.queryOne("SELECT SUM(i.ENERGY_KCAL) FROM FOOD_LOG_ENTRIES e JOIN FOOD_LOG_ITEMS i ON i.ENTRY_ID = e.ID WHERE e.USER_ID = ? AND e.EATEN_ON = ? AND e.DELETED_AT IS NULL", b(u, d), rs -> rs.getBigDecimal(1));
        Integer entries = db.queryOne("SELECT COUNT(*) FROM FOOD_LOG_ENTRIES WHERE USER_ID = ? AND EATEN_ON = ? AND DELETED_AT IS NULL", b(u, d), rs -> rs.getInt(1));
        Integer due = db.queryOne("SELECT COUNT(*) FROM WORK_TASKS WHERE USER_ID = ? AND STATUS <> 'DONE' AND STATUS <> 'BLOCK' AND DUE_DATE <= ?", b(u, d), rs -> rs.getInt(1));
        Integer blocked = db.queryOne("SELECT COUNT(*) FROM WORK_TASKS WHERE USER_ID = ? AND STATUS = 'BLOCK'", b(u), rs -> rs.getInt(1));
        Integer meet = db.queryOne("SELECT COUNT(*) FROM WORK_MEETINGS WHERE USER_ID = ? AND MEET_DATE = ?", b(u, d), rs -> rs.getInt(1));
        Integer[] daily = db.queryOne("SELECT GENERAL, MOOD FROM HEALTH_DAILY WHERE USER_ID = ? AND LOG_DATE = ?", b(u, d), rs -> new Integer[] {nint(rs, 1), nint(rs, 2)});
        Integer meds = db.queryOne("SELECT COUNT(*) FROM HEALTH_MEDS WHERE USER_ID = ? AND ACTIVE = 1", b(u), rs -> rs.getInt(1));
        YearMonth ym = YearMonth.from(d);
        BigDecimal exp = db.queryOne("SELECT COALESCE(SUM(AMOUNT), 0) FROM MONEY_TX WHERE USER_ID = ? AND KIND = 'EXPENSE' AND TX_DATE >= ? AND TX_DATE < ?", b(u, ym.atDay(1), ym.plusMonths(1).atDay(1)), rs -> rs.getBigDecimal(1));
        BigDecimal inc = db.queryOne("SELECT COALESCE(SUM(AMOUNT), 0) FROM MONEY_TX WHERE USER_ID = ? AND KIND = 'INCOME' AND TX_DATE >= ? AND TX_DATE < ?", b(u, ym.atDay(1), ym.plusMonths(1).atDay(1)), rs -> rs.getBigDecimal(1));
        BigDecimal budget = db.queryOne("SELECT AMOUNT FROM MONEY_BUDGETS WHERE USER_ID = ? AND MONTH_START = ? AND CATEGORY IS NULL", b(u, ym.atDay(1)), rs -> rs.getBigDecimal(1));
        LocalDate monday = d.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        Integer[] wk = db.queryOne("SELECT COUNT(*), COALESCE(SUM(DURATION_MIN), 0) FROM SPORT_SESSIONS WHERE USER_ID = ? AND STATUS = 'DONE' AND SESSION_DATE BETWEEN ? AND ?", b(u, monday, monday.plusDays(6)), rs -> new Integer[] {rs.getInt(1), rs.getInt(2)});
        LocalDate next = db.queryOne("SELECT MIN(SESSION_DATE) FROM SPORT_SESSIONS WHERE USER_ID = ? AND STATUS = 'PLANNED' AND SESSION_DATE >= ?", b(u, d), rs -> rs.getObject(1, LocalDate.class));
        String[] care = new String[2];
        db.query("SELECT PERIOD, STATUS FROM CARE_LOGS WHERE USER_ID = ? AND LOG_DATE = ?", b(u, d), rs -> { care["AM".equals(rs.getString(1)) ? 0 : 1] = rs.getString(2); return null; });
        return new Summary(new Food(kcal, goals.targetKcal(u), entries == null ? 0 : entries), new Work(n(due), n(blocked), n(meet)), new Health(daily == null ? null : daily[0], daily == null ? null : daily[1], n(meds)),
                new Money(exp, inc, budget), new Sport(wk == null ? 0 : wk[0], wk == null ? 0 : wk[1], next), new Care(care[0], care[1]));
    }

    @GET
    @Path("/search")
    public List<Hit> search(@QueryParam("q") String q) {
        if (q == null || q.strip().length() < 2) return List.of();
        String like = "%" + q.strip().toLowerCase().replace("%", "").replace("_", "") + "%";
        UUID u = user.id();
        List<Hit> out = new ArrayList<>();
        for (FoodDto f : foods.search(u, q.strip(), 5, null)) out.add(new Hit("food", "Alimento", f.displayName(), f.categoryName(), null, "/alimentos/" + f.variantId()));
        recipes.list(u).stream().filter(r -> r.title().toLowerCase().contains(q.strip().toLowerCase())).limit(5).forEach(r -> out.add(new Hit("food", "Receta", r.title(), null, null, "/recetas/" + r.id())));
        out.addAll(db.query("SELECT DISTINCT i.DISPLAY_NAME, e.EATEN_ON FROM FOOD_LOG_ITEMS i JOIN FOOD_LOG_ENTRIES e ON e.ID = i.ENTRY_ID WHERE e.USER_ID = ? AND e.DELETED_AT IS NULL AND LOWER(i.DISPLAY_NAME) LIKE ? ORDER BY e.EATEN_ON DESC FETCH FIRST 5 ROWS ONLY",
                b(u, like), rs -> new Hit("food", "Comida registrada", rs.getString(1), null, rs.getObject(2, LocalDate.class), "/hoy?date=" + rs.getObject(2, LocalDate.class))));
        out.addAll(rows("work", "Nota de trabajo", "SELECT TITLE, NULL, ENTRY_DATE FROM WORK_ENTRIES WHERE USER_ID = ? AND LOWER(TITLE) LIKE ?", like, "/trabajo/historial"));
        out.addAll(rows("work", "Tarea", "SELECT TITLE, STATUS, DUE_DATE FROM WORK_TASKS WHERE USER_ID = ? AND LOWER(TITLE) LIKE ?", like, "/trabajo"));
        out.addAll(rows("work", "Reunión", "SELECT TITLE, PARTICIPANTS, MEET_DATE FROM WORK_MEETINGS WHERE USER_ID = ? AND LOWER(TITLE) LIKE ?", like, "/trabajo"));
        out.addAll(rows("work", "Proyecto", "SELECT NAME, NULL, NULL FROM WORK_PROJECTS WHERE USER_ID = ? AND LOWER(NAME) LIKE ?", like, "/trabajo"));
        out.addAll(rows("money", "Movimiento", "SELECT TITLE, CATEGORY, TX_DATE FROM MONEY_TX WHERE USER_ID = ? AND (LOWER(TITLE) LIKE ? OR LOWER(CATEGORY) LIKE ?)", like, "/economia"));
        out.addAll(rows("sport", "Entrenamiento", "SELECT COALESCE(LABEL, TYPE), SUBTYPE, SESSION_DATE FROM SPORT_SESSIONS WHERE USER_ID = ? AND (LOWER(COALESCE(LABEL, '')) LIKE ? OR LOWER(COALESCE(NOTE, '')) LIKE ? OR LOWER(COALESCE(SUBTYPE, '')) LIKE ?)", like, "/deporte"));
        out.addAll(rows("care", "Producto", "SELECT NAME, BRAND, NULL FROM CARE_PRODUCTS WHERE USER_ID = ? AND (LOWER(NAME) LIKE ? OR LOWER(COALESCE(BRAND, '')) LIKE ?)", like, "/cuidado"));
        out.addAll(rows("health", "Síntoma", "SELECT NAME, NULL, LOG_DATE FROM HEALTH_SYMPTOMS WHERE USER_ID = ? AND LOWER(NAME) LIKE ?", like, "/salud"));
        out.addAll(rows("health", "Medicación", "SELECT NAME, DOSE, NULL FROM HEALTH_MEDS WHERE USER_ID = ? AND LOWER(NAME) LIKE ?", like, "/salud"));
        out.addAll(rows("health", "Cita", "SELECT SPECIALTY, PROVIDER, APPT_DATE FROM HEALTH_APPTS WHERE USER_ID = ? AND LOWER(SPECIALTY) LIKE ?", like, "/salud"));
        return out;
    }

    @GET
    @Path("/calendar")
    public List<Item> calendar(@QueryParam("from") String from, @QueryParam("to") String to) {
        LocalDate f = date(from, LocalDate.now().withDayOfMonth(1));
        LocalDate t = date(to, f.plusMonths(1).minusDays(1));
        if (t.isBefore(f) || f.plusDays(93).isBefore(t)) throw new IllegalArgumentException("El intervalo debe ir de 1 a 94 días.");
        UUID u = user.id();
        List<Item> out = new ArrayList<>();
        out.addAll(db.query("SELECT DUE_DATE, TITLE FROM WORK_TASKS WHERE USER_ID = ? AND STATUS <> 'DONE' AND DUE_DATE BETWEEN ? AND ?", b(u, f, t), rs -> new Item("work", "Tarea", rs.getObject(1, LocalDate.class), null, rs.getString(2), "/trabajo")));
        out.addAll(db.query("SELECT MEET_DATE, MEET_TIME, TITLE FROM WORK_MEETINGS WHERE USER_ID = ? AND MEET_DATE BETWEEN ? AND ?", b(u, f, t), rs -> new Item("work", "Reunión", rs.getObject(1, LocalDate.class), rs.getString(2), rs.getString(3), "/trabajo")));
        out.addAll(db.query("SELECT APPT_DATE, APPT_TIME, SPECIALTY FROM HEALTH_APPTS WHERE USER_ID = ? AND DONE = 0 AND APPT_DATE BETWEEN ? AND ?", b(u, f, t), rs -> new Item("health", "Cita médica", rs.getObject(1, LocalDate.class), rs.getString(2), rs.getString(3), "/salud")));
        out.addAll(db.query("SELECT SESSION_DATE, COALESCE(LABEL, TYPE) FROM SPORT_SESSIONS WHERE USER_ID = ? AND STATUS = 'PLANNED' AND SESSION_DATE BETWEEN ? AND ?", b(u, f, t), rs -> new Item("sport", "Entrenamiento planificado", rs.getObject(1, LocalDate.class), null, rs.getString(2), "/deporte")));
        out.addAll(db.query("SELECT NEXT_DATE, TITLE FROM MONEY_RECURRING WHERE USER_ID = ? AND ACTIVE = 1 AND NEXT_DATE BETWEEN ? AND ?", b(u, f, t), rs -> new Item("money", "Pago previsto", rs.getObject(1, LocalDate.class), null, rs.getString(2), "/economia")));
        out.sort((a, c) -> a.date().compareTo(c.date()));
        return out;
    }

    private List<Hit> rows(String module, String kind, String sql, String like, String route) {
        int params = (int) sql.chars().filter(ch -> ch == '?').count();
        Object[] args = new Object[params];
        args[0] = user.id();
        for (int i = 1; i < params; i++) args[i] = like;
        return db.query(sql + " FETCH FIRST 5 ROWS ONLY", b(args), rs -> new Hit(module, kind, rs.getString(1), rs.getString(2), rs.getObject(3, LocalDate.class), route));
    }

    private static int n(Integer v) { return v == null ? 0 : v; }

    private static Integer nint(java.sql.ResultSet rs, int i) throws java.sql.SQLException {
        int v = rs.getInt(i);
        return rs.wasNull() ? null : v;
    }

    private static Db.Binder b(Object... args) {
        return ps -> {
            int k = 1;
            for (Object a : args) { if (a instanceof UUID x) ps.setBytes(k++, Ids.toRaw(x)); else ps.setObject(k++, a); }
        };
    }

    private static LocalDate date(String s, LocalDate def) {
        try { return s == null || s.isBlank() ? def : LocalDate.parse(s); } catch (DateTimeParseException e) { throw new IllegalArgumentException("Fecha no válida (use AAAA-MM-DD)."); }
    }
}
