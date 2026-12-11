package es.fitona.app.care;

import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import es.fitona.app.security.CurrentUser;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.NotFoundException;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.math.BigDecimal;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Cuidado personal: inventario de productos, rutinas con pasos ordenados y registro de lo realmente usado cada mañana/noche.
 * No hay catálogo externo, ni recomendaciones dermatológicas, ni se interpreta la ausencia de registro como incumplimiento.
 */
@Path("/api/v1/care")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class CareResource {

    private static final String PRODUCT_COLS = "ID, NAME, BRAND, CATEGORY, STATUS, FAVORITE, REORDER, PRICE, BOUGHT_ON, OPENED_ON, PAO_MONTHS, EXPIRES_ON, RATING, NOTE, RETIRED_REASON";

    public record Product(UUID id, String name, String brand, String category, String status, boolean favorite, boolean reorder, BigDecimal price,
                          LocalDate boughtOn, LocalDate openedOn, Integer paoMonths, LocalDate expiresOn, Integer rating, String note, String retiredReason) {}

    public record ProductReq(@NotBlank @Size(max = 120) String name, @Size(max = 80) String brand, @NotBlank @Size(max = 40) String category,
                             @NotNull @Pattern(regexp = "AVAILABLE|IN_USE|UNOPENED|LOW|EMPTY|RETIRED") String status, Boolean favorite, Boolean reorder,
                             @DecimalMin("0") @DecimalMax("99999") BigDecimal price, LocalDate boughtOn, LocalDate openedOn,
                             @Min(1) @Max(120) Integer paoMonths, LocalDate expiresOn, @Min(1) @Max(5) Integer rating, @Size(max = 500) String note,
                             @Size(max = 200) String retiredReason) {}

    public record ProductStats(Product product, int uses, LocalDate firstUsed, LocalDate lastUsed, List<String> routines) {}

    public record Step(UUID productId, String productName, boolean active, String note) {}

    public record Routine(UUID id, String name, String period, boolean active, List<Step> steps) {}

    public record StepReq(@NotNull UUID productId, Boolean active, @Size(max = 200) String note) {}

    public record RoutineReq(@NotBlank @Size(max = 80) String name, @NotNull @Pattern(regexp = "AM|PM|ANY") String period, Boolean active,
                             @NotNull @Size(max = 30) @Valid List<StepReq> steps) {}

    public record Log(String period, String status, UUID routineId, String routineName, String note, List<UUID> productIds, List<String> productNames) {}

    public record Skin(LocalDate date, Integer dryness, Integer sensitivity, Integer irritation, Integer oiliness, Integer overall, String note) {}

    public record Day(LocalDate date, Log am, Log pm, Skin skin) {}

    public record LogReq(@NotNull LocalDate date, @NotNull @Pattern(regexp = "AM|PM") String period, UUID routineId, @Size(max = 40) List<UUID> productIds,
                         boolean skipped, @Size(max = 500) String note) {}

    public record SkinReq(@NotNull LocalDate date, @Min(1) @Max(5) Integer dryness, @Min(1) @Max(5) Integer sensitivity, @Min(1) @Max(5) Integer irritation,
                          @Min(1) @Max(5) Integer oiliness, @Min(1) @Max(5) Integer overall, @Size(max = 500) String note) {}

    public record CalDay(LocalDate date, String am, String pm, boolean skin) {}

    @Inject
    Db db;

    @Inject
    CurrentUser user;

    // ---------------- productos ----------------

    @GET
    @Path("/products")
    public List<Product> products(@QueryParam("state") String state, @QueryParam("q") String q, @QueryParam("category") String category) {
        StringBuilder sql = new StringBuilder("SELECT " + PRODUCT_COLS + " FROM CARE_PRODUCTS WHERE USER_ID = ?");
        List<Object> a = new ArrayList<>(List.of(user.id()));
        if ("retired".equals(state)) sql.append(" AND STATUS = 'RETIRED'"); else if (!"all".equals(state)) sql.append(" AND STATUS <> 'RETIRED'");
        if (category != null && !category.isBlank()) { sql.append(" AND CATEGORY = ?"); a.add(category); }
        if (q != null && !q.isBlank()) { sql.append(" AND (LOWER(NAME) LIKE ? OR LOWER(COALESCE(BRAND, '')) LIKE ?)"); String l = "%" + q.strip().toLowerCase().replace("%", "") + "%"; a.add(l); a.add(l); }
        sql.append(" ORDER BY FAVORITE DESC, NAME");
        return db.query(sql.toString(), ps -> bind(ps, a), CareResource::product);
    }

    @POST
    @Path("/products")
    public Response createProduct(@Valid ProductReq r) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO CARE_PRODUCTS (ID, USER_ID, NAME, BRAND, CATEGORY, STATUS, FAVORITE, REORDER, PRICE, BOUGHT_ON, OPENED_ON, PAO_MONTHS, EXPIRES_ON, RATING, NOTE, RETIRED_REASON) "
                + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", ps -> { ps.setBytes(1, Ids.toRaw(id)); ps.setBytes(2, Ids.toRaw(user.id())); bindProduct(ps, 3, r); });
        return Response.status(201).entity(product(id)).build();
    }

    @PUT
    @Path("/products/{id}")
    public Product updateProduct(@PathParam("id") UUID id, @Valid ProductReq r) {
        int n = db.update("UPDATE CARE_PRODUCTS SET NAME = ?, BRAND = ?, CATEGORY = ?, STATUS = ?, FAVORITE = ?, REORDER = ?, PRICE = ?, BOUGHT_ON = ?, OPENED_ON = ?, PAO_MONTHS = ?, "
                + "EXPIRES_ON = ?, RATING = ?, NOTE = ?, RETIRED_REASON = ? WHERE ID = ? AND USER_ID = ?", ps -> {
            bindProduct(ps, 1, r);
            ps.setBytes(15, Ids.toRaw(id));
            ps.setBytes(16, Ids.toRaw(user.id()));
        });
        if (n == 0) throw new NotFoundException();
        return product(id);
    }

    @GET
    @Path("/products/{id}/stats")
    public ProductStats stats(@PathParam("id") UUID id) {
        Product p = product(id);
        Object[] u = db.queryOne("SELECT COUNT(*), MIN(l.LOG_DATE), MAX(l.LOG_DATE) FROM CARE_LOG_ITEMS i JOIN CARE_LOGS l ON l.ID = i.LOG_ID WHERE i.USER_ID = ? AND i.PRODUCT_ID = ?",
                ps -> bind(ps, List.of(user.id(), id)), rs -> new Object[] {rs.getInt(1), rs.getObject(2, LocalDate.class), rs.getObject(3, LocalDate.class)});
        List<String> routines = db.query("SELECT DISTINCT r.NAME FROM CARE_ROUTINE_STEPS s JOIN CARE_ROUTINES r ON r.ID = s.ROUTINE_ID WHERE s.USER_ID = ? AND s.PRODUCT_ID = ? ORDER BY r.NAME",
                ps -> bind(ps, List.of(user.id(), id)), rs -> rs.getString(1));
        return new ProductStats(p, (Integer) u[0], (LocalDate) u[1], (LocalDate) u[2], routines);
    }

    // ---------------- rutinas ----------------

    @GET
    @Path("/routines")
    public List<Routine> routines() {
        List<Routine> base = db.query("SELECT ID, NAME, PERIOD, ACTIVE FROM CARE_ROUTINES WHERE USER_ID = ? ORDER BY PERIOD, CREATED_AT",
                ps -> bind(ps, List.of(user.id())), rs -> new Routine(Ids.fromRaw(rs.getBytes(1)), rs.getString(2), rs.getString(3), rs.getInt(4) == 1, new ArrayList<>()));
        Map<UUID, List<Step>> steps = new LinkedHashMap<>();
        db.query("SELECT s.ROUTINE_ID, s.PRODUCT_ID, p.NAME, s.ACTIVE, s.NOTE FROM CARE_ROUTINE_STEPS s JOIN CARE_PRODUCTS p ON p.ID = s.PRODUCT_ID WHERE s.USER_ID = ? ORDER BY s.SORT_ORDER",
                ps -> bind(ps, List.of(user.id())), rs -> {
                    steps.computeIfAbsent(Ids.fromRaw(rs.getBytes(1)), k -> new ArrayList<>()).add(new Step(Ids.fromRaw(rs.getBytes(2)), rs.getString(3), rs.getInt(4) == 1, rs.getString(5)));
                    return null;
                });
        return base.stream().map(r -> new Routine(r.id(), r.name(), r.period(), r.active(), steps.getOrDefault(r.id(), List.of()))).toList();
    }

    @POST
    @Path("/routines")
    @Transactional
    public Response createRoutine(@Valid RoutineReq r) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO CARE_ROUTINES (ID, USER_ID, NAME, PERIOD, ACTIVE) VALUES (?, ?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(id)); ps.setBytes(2, Ids.toRaw(user.id())); ps.setString(3, r.name().strip()); ps.setString(4, r.period()); ps.setInt(5, Boolean.FALSE.equals(r.active()) ? 0 : 1);
        });
        saveSteps(id, r.steps());
        return Response.status(201).entity(routine(id)).build();
    }

    @PUT
    @Path("/routines/{id}")
    @Transactional
    public Routine updateRoutine(@PathParam("id") UUID id, @Valid RoutineReq r) {
        int n = db.update("UPDATE CARE_ROUTINES SET NAME = ?, PERIOD = ?, ACTIVE = ? WHERE ID = ? AND USER_ID = ?", ps -> {
            ps.setString(1, r.name().strip()); ps.setString(2, r.period()); ps.setInt(3, Boolean.FALSE.equals(r.active()) ? 0 : 1); ps.setBytes(4, Ids.toRaw(id)); ps.setBytes(5, Ids.toRaw(user.id()));
        });
        if (n == 0) throw new NotFoundException();
        db.update("DELETE FROM CARE_ROUTINE_STEPS WHERE ROUTINE_ID = ? AND USER_ID = ?", ps -> bind(ps, List.of(id, user.id())));
        saveSteps(id, r.steps());
        return routine(id);
    }

    @DELETE
    @Path("/routines/{id}")
    public Response deleteRoutine(@PathParam("id") UUID id) {
        int n = db.update("DELETE FROM CARE_ROUTINES WHERE ID = ? AND USER_ID = ?", ps -> bind(ps, List.of(id, user.id())));
        if (n == 0) throw new NotFoundException();
        return Response.noContent().build();
    }

    // ---------------- registro diario ----------------

    @GET
    @Path("/day")
    public Day day(@QueryParam("date") String date) {
        LocalDate d = date(date);
        Map<String, Log> logs = new LinkedHashMap<>();
        List<Object[]> rows = db.query("SELECT ID, PERIOD, STATUS, ROUTINE_ID, ROUTINE_NAME, NOTE FROM CARE_LOGS WHERE USER_ID = ? AND LOG_DATE = ?", ps -> bind(ps, List.of(user.id(), d)),
                rs -> new Object[] {Ids.fromRaw(rs.getBytes(1)), rs.getString(2), rs.getString(3), rs.getBytes(4) == null ? null : Ids.fromRaw(rs.getBytes(4)), rs.getString(5), rs.getString(6)});
        for (Object[] r : rows) {
            List<UUID> ids = new ArrayList<>();
            List<String> names = new ArrayList<>();
            db.query("SELECT PRODUCT_ID, PRODUCT_NAME FROM CARE_LOG_ITEMS WHERE LOG_ID = ? AND USER_ID = ? ORDER BY PRODUCT_NAME", ps -> bind(ps, List.of((UUID) r[0], user.id())), rs -> {
                if (rs.getBytes(1) != null) ids.add(Ids.fromRaw(rs.getBytes(1)));
                names.add(rs.getString(2));
                return null;
            });
            logs.put((String) r[1], new Log((String) r[1], (String) r[2], (UUID) r[3], (String) r[4], (String) r[5], ids, names));
        }
        return new Day(d, logs.get("AM"), logs.get("PM"), skin(d));
    }

    /** Guarda (o corrige) lo realizado en una mañana/noche. «DONE» solo si se usó todo lo activo de la rutina elegida. */
    @PUT
    @Path("/log")
    @Transactional
    public Day saveLog(@Valid LogReq r) {
        List<UUID> ids = r.productIds() == null ? List.of() : r.productIds().stream().distinct().toList();
        if (!r.skipped() && ids.isEmpty()) throw new IllegalArgumentException("Marca algún producto o «Hoy no he realizado la rutina».");
        String routineName = null;
        Routine routine = null;
        if (r.routineId() != null) {
            routine = routines().stream().filter(x -> x.id().equals(r.routineId())).findFirst().orElseThrow(NotFoundException::new);
            routineName = routine.name();
        }
        List<String> names = new ArrayList<>();
        for (UUID p : ids) names.add(product(p).name());
        String status;
        if (r.skipped()) status = "SKIPPED";
        else if (routine != null && routine.steps().stream().filter(Step::active).allMatch(s -> ids.contains(s.productId()))) status = "DONE";
        else status = routine == null ? "DONE" : "PARTIAL";
        db.update("DELETE FROM CARE_LOGS WHERE USER_ID = ? AND LOG_DATE = ? AND PERIOD = ?", ps -> bind(ps, List.of(user.id(), r.date(), r.period())));
        UUID logId = UUID.randomUUID();
        String rn = routineName;
        db.update("INSERT INTO CARE_LOGS (ID, USER_ID, LOG_DATE, PERIOD, STATUS, ROUTINE_ID, ROUTINE_NAME, NOTE) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(logId)); ps.setBytes(2, Ids.toRaw(user.id())); ps.setObject(3, r.date()); ps.setString(4, r.period()); ps.setString(5, status);
            ps.setBytes(6, r.routineId() == null ? null : Ids.toRaw(r.routineId())); ps.setString(7, rn); ps.setString(8, r.note());
        });
        if (!r.skipped()) {
            for (int i = 0; i < ids.size(); i++) {
                UUID pid = ids.get(i);
                String nm = names.get(i);
                db.update("INSERT INTO CARE_LOG_ITEMS (USER_ID, LOG_ID, PRODUCT_ID, PRODUCT_NAME) VALUES (?, ?, ?, ?)", ps -> {
                    ps.setBytes(1, Ids.toRaw(user.id())); ps.setBytes(2, Ids.toRaw(logId)); ps.setBytes(3, Ids.toRaw(pid)); ps.setString(4, nm);
                });
            }
        }
        return day(r.date().toString());
    }

    @DELETE
    @Path("/log")
    public Response deleteLog(@QueryParam("date") String date, @QueryParam("period") String period) {
        int n = db.update("DELETE FROM CARE_LOGS WHERE USER_ID = ? AND LOG_DATE = ? AND PERIOD = ?", ps -> bind(ps, List.of(user.id(), date(date), "PM".equals(period) ? "PM" : "AM")));
        if (n == 0) throw new NotFoundException();
        return Response.noContent().build();
    }

    @GET
    @Path("/calendar")
    public List<CalDay> calendar(@QueryParam("month") String month) {
        YearMonth ym;
        try { ym = month == null || month.isBlank() ? YearMonth.now() : YearMonth.parse(month); } catch (DateTimeParseException e) { throw new IllegalArgumentException("Mes no válido (use AAAA-MM)."); }
        Map<LocalDate, String[]> m = new LinkedHashMap<>();
        db.query("SELECT LOG_DATE, PERIOD, STATUS FROM CARE_LOGS WHERE USER_ID = ? AND LOG_DATE >= ? AND LOG_DATE < ?", ps -> bind(ps, List.of(user.id(), ym.atDay(1), ym.plusMonths(1).atDay(1))), rs -> {
            m.computeIfAbsent(rs.getObject(1, LocalDate.class), k -> new String[2])["AM".equals(rs.getString(2)) ? 0 : 1] = rs.getString(3);
            return null;
        });
        List<LocalDate> skinDays = db.query("SELECT LOG_DATE FROM CARE_SKIN WHERE USER_ID = ? AND LOG_DATE >= ? AND LOG_DATE < ?", ps -> bind(ps, List.of(user.id(), ym.atDay(1), ym.plusMonths(1).atDay(1))), rs -> rs.getObject(1, LocalDate.class));
        List<CalDay> out = new ArrayList<>();
        for (int d = 1; d <= ym.lengthOfMonth(); d++) {
            LocalDate day = ym.atDay(d);
            String[] s = m.get(day);
            out.add(new CalDay(day, s == null ? null : s[0], s == null ? null : s[1], skinDays.contains(day)));
        }
        return out;
    }

    // ---------------- piel ----------------

    @PUT
    @Path("/skin")
    @Transactional
    public Skin saveSkin(@Valid SkinReq r) {
        db.update("DELETE FROM CARE_SKIN WHERE USER_ID = ? AND LOG_DATE = ?", ps -> bind(ps, List.of(user.id(), r.date())));
        db.update("INSERT INTO CARE_SKIN (USER_ID, LOG_DATE, DRYNESS, SENSITIVITY, IRRITATION, OILINESS, OVERALL, NOTE) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(user.id())); ps.setObject(2, r.date());
            int i = 3;
            for (Integer v : new Integer[] {r.dryness(), r.sensitivity(), r.irritation(), r.oiliness(), r.overall()}) { if (v == null) ps.setNull(i++, java.sql.Types.INTEGER); else ps.setInt(i++, v); }
            ps.setString(8, r.note());
        });
        return skin(r.date());
    }

    /** Días con sensaciones de la piel y productos usados, uno junto a otro: coincidencias observadas, no causas. */
    @GET
    @Path("/history")
    public List<Map<String, Object>> history(@QueryParam("from") String from, @QueryParam("to") String to) {
        LocalDate t = to == null || to.isBlank() ? LocalDate.now() : date(to);
        LocalDate f = from == null || from.isBlank() ? t.minusDays(29) : date(from);
        if (f.isAfter(t) || f.plusDays(366).isBefore(t)) throw new IllegalArgumentException("El intervalo debe ir de 1 a 366 días.");
        List<Map<String, Object>> out = new ArrayList<>();
        for (LocalDate d = t; !d.isBefore(f); d = d.minusDays(1)) {
            Day day = day(d.toString());
            if (day.am() == null && day.pm() == null && day.skin() == null) continue;
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("date", d); m.put("am", day.am()); m.put("pm", day.pm()); m.put("skin", day.skin());
            out.add(m);
        }
        return out;
    }

    // ---------------- utilidades ----------------

    private Skin skin(LocalDate d) {
        return db.queryOne("SELECT DRYNESS, SENSITIVITY, IRRITATION, OILINESS, OVERALL, NOTE FROM CARE_SKIN WHERE USER_ID = ? AND LOG_DATE = ?", ps -> bind(ps, List.of(user.id(), d)),
                rs -> new Skin(d, integer(rs, 1), integer(rs, 2), integer(rs, 3), integer(rs, 4), integer(rs, 5), rs.getString(6)));
    }

    private Routine routine(UUID id) {
        return routines().stream().filter(r -> r.id().equals(id)).findFirst().orElseThrow(NotFoundException::new);
    }

    private void saveSteps(UUID routine, List<StepReq> steps) {
        int order = 0;
        for (StepReq s : steps) {
            product(s.productId()); // comprueba que el producto es de esta persona
            int o = ++order;
            db.update("INSERT INTO CARE_ROUTINE_STEPS (USER_ID, ROUTINE_ID, PRODUCT_ID, SORT_ORDER, ACTIVE, NOTE) VALUES (?, ?, ?, ?, ?, ?)", ps -> {
                ps.setBytes(1, Ids.toRaw(user.id())); ps.setBytes(2, Ids.toRaw(routine)); ps.setBytes(3, Ids.toRaw(s.productId())); ps.setInt(4, o);
                ps.setInt(5, Boolean.FALSE.equals(s.active()) ? 0 : 1); ps.setString(6, s.note());
            });
        }
    }

    private Product product(UUID id) {
        Product p = db.queryOne("SELECT " + PRODUCT_COLS + " FROM CARE_PRODUCTS WHERE ID = ? AND USER_ID = ?", ps -> bind(ps, List.of(id, user.id())), CareResource::product);
        if (p == null) throw new NotFoundException();
        return p;
    }

    private static Product product(java.sql.ResultSet rs) throws SQLException {
        return new Product(Ids.fromRaw(rs.getBytes(1)), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5), rs.getInt(6) == 1, rs.getInt(7) == 1, rs.getBigDecimal(8),
                rs.getObject(9, LocalDate.class), rs.getObject(10, LocalDate.class), integer(rs, 11), rs.getObject(12, LocalDate.class), integer(rs, 13), rs.getString(14), rs.getString(15));
    }

    private static void bindProduct(java.sql.PreparedStatement ps, int i, ProductReq r) throws SQLException {
        ps.setString(i++, r.name().strip());
        ps.setString(i++, r.brand());
        ps.setString(i++, r.category().strip());
        ps.setString(i++, r.status());
        ps.setInt(i++, Boolean.TRUE.equals(r.favorite()) ? 1 : 0);
        ps.setInt(i++, Boolean.TRUE.equals(r.reorder()) ? 1 : 0);
        ps.setBigDecimal(i++, r.price());
        ps.setObject(i++, r.boughtOn());
        ps.setObject(i++, r.openedOn());
        if (r.paoMonths() == null) ps.setNull(i++, java.sql.Types.INTEGER); else ps.setInt(i++, r.paoMonths());
        ps.setObject(i++, r.expiresOn());
        if (r.rating() == null) ps.setNull(i++, java.sql.Types.INTEGER); else ps.setInt(i++, r.rating());
        ps.setString(i++, r.note());
        ps.setString(i, r.retiredReason());
    }

    private static void bind(java.sql.PreparedStatement ps, List<?> args) throws SQLException {
        int i = 1;
        for (Object a : args) { if (a instanceof UUID u) ps.setBytes(i++, Ids.toRaw(u)); else ps.setObject(i++, a); }
    }

    private static Integer integer(java.sql.ResultSet rs, int i) throws SQLException {
        int v = rs.getInt(i);
        return rs.wasNull() ? null : v;
    }

    private static LocalDate date(String s) {
        try { return s == null || s.isBlank() ? LocalDate.now() : LocalDate.parse(s); } catch (DateTimeParseException e) { throw new IllegalArgumentException("Fecha no válida (use AAAA-MM-DD)."); }
    }
}
