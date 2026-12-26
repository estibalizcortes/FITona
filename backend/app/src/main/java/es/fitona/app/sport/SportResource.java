package es.fitona.app.sport;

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
import java.math.RoundingMode;
import java.sql.SQLException;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Deporte: carreras, fuerza, bachata, caminatas y actividades propias; lo planificado se distingue de lo realizado. El ritmo se calcula
 * (distancia y duración); no se estiman calorías. Las estadísticas cuentan todo el historial.
 */
@Path("/api/v1/sport")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class SportResource {

    public record SetReq(@NotBlank @Size(max = 120) String exercise, @Min(1) @Max(99) int setNo, @Min(0) @Max(9999) Integer reps,
                         @DecimalMin("0") @DecimalMax("9999") BigDecimal weightKg, @Min(1) @Max(99999) Integer durationSec) {}

    public record SessionReq(@NotNull LocalDate date, @NotNull @Pattern(regexp = "PLANNED|DONE|CANCELLED|REST") String status,
                             @NotNull @Pattern(regexp = "RUN|STRENGTH|BACHATA|WALK|CUSTOM") String type, @Size(max = 80) String label, @Size(max = 30) String subtype,
                             @Min(1) @Max(2000) Integer durationMin, @DecimalMin("0") @DecimalMax("1000") BigDecimal distanceKm, @Min(30) @Max(250) Integer avgHr,
                             @Min(1) @Max(10) Integer rpe, @Size(max = 200) String feeling, @Size(max = 300) String techniques, @Size(max = 500) String note,
                             UUID routineId, @Size(max = 300) @Valid List<SetReq> sets,
                             @Min(30) @Max(250) Integer maxHr, @Min(1) @Max(20000) Integer kcal, @Min(0) @Max(15000) Integer elevationM) {}

    public record Session(UUID id, LocalDate date, String status, String type, String label, String subtype, Integer durationMin, BigDecimal distanceKm, Integer paceSecPerKm,
                          Integer avgHr, Integer rpe, String feeling, String techniques, String note, UUID routineId, String routineName, List<SetReq> sets,
                          Integer maxHr, Integer kcal, Integer elevationM) {}

    public record ItemReq(@NotBlank @Size(max = 120) String name, @Min(1) @Max(99) Integer sets, @Min(1) @Max(999) Integer reps, @DecimalMin("0") @DecimalMax("9999") BigDecimal weightKg,
                          @Min(1) @Max(99999) Integer durationSec, @DecimalMin("0") @DecimalMax("1000") BigDecimal distanceKm, @Min(0) @Max(3600) Integer restSec, @Size(max = 200) String note) {}

    public record RoutineReq(@NotBlank @Size(max = 80) String name, @NotNull @Pattern(regexp = "STRENGTH|RUN") String kind, @Size(max = 300) String note,
                             @NotNull @Size(max = 60) @Valid List<ItemReq> items) {}

    public record Routine(UUID id, String name, String kind, String note, List<ItemReq> items) {}

    public record TypeMin(String type, String label, int sessions, int minutes, BigDecimal km) {}

    public record YearSum(int year, int sessions, int minutes, BigDecimal km) {}

    /** Todo lo realizado. Calorías, desnivel y pasos: suma de lo que se conoce; null si no se conoce ninguno. */
    public record Total(LocalDate since, int sessions, int minutes, BigDecimal km, Integer kcal, Integer elevationM, Integer steps) {}

    public record Best(int meters, int seconds, LocalDate date) {}

    public record RunPoint(LocalDate date, BigDecimal distanceKm, int durationMin, Integer paceSecPerKm) {}

    public record ExPoint(LocalDate date, BigDecimal maxWeightKg, BigDecimal volumeKg, int sets) {}

    public record Stats(LocalDate weekFrom, int weekSessions, int weekMinutes, BigDecimal weekKm, int weekStrength, BigDecimal weekBachataHours, List<TypeMin> byType,
                        List<RunPoint> runs, RunPoint longestRun, RunPoint fastestRun, Map<String, List<ExPoint>> strength, LocalDate nextPlanned,
                        Total total, List<YearSum> years, List<Integer> byDay, List<Best> bests) {}

    @Inject
    Db db;

    @Inject
    CurrentUser user;

    // ---------------- sesiones ----------------

    @GET
    @Path("/sessions")
    public List<Session> sessions(@QueryParam("from") String from, @QueryParam("to") String to, @QueryParam("type") String type, @QueryParam("status") String status) {
        LocalDate t = date(to, LocalDate.now().plusDays(60));
        LocalDate f = date(from, t.minusDays(120));
        List<Object> a = new ArrayList<>(List.of(user.id(), f, t));
        String sql = "SELECT ID, SESSION_DATE, STATUS, TYPE, LABEL, SUBTYPE, DURATION_MIN, DISTANCE_KM, AVG_HR, RPE, FEELING, TECHNIQUES, NOTE, ROUTINE_ID, ROUTINE_NAME, MAX_HR, KCAL, ELEVATION_M FROM SPORT_SESSIONS "
                + "WHERE USER_ID = ? AND SESSION_DATE BETWEEN ? AND ?";
        if (type != null && type.matches("RUN|STRENGTH|BACHATA|WALK|CUSTOM")) { sql += " AND TYPE = ?"; a.add(type); }
        if (status != null && status.matches("PLANNED|DONE|CANCELLED|REST")) { sql += " AND STATUS = ?"; a.add(status); }
        return db.query(sql + " ORDER BY SESSION_DATE DESC, CREATED_AT DESC", b(a.toArray()), rs -> session(rs, null));
    }

    @GET
    @Path("/sessions/{id}")
    public Session session(@PathParam("id") UUID id) {
        Session s = db.queryOne("SELECT ID, SESSION_DATE, STATUS, TYPE, LABEL, SUBTYPE, DURATION_MIN, DISTANCE_KM, AVG_HR, RPE, FEELING, TECHNIQUES, NOTE, ROUTINE_ID, ROUTINE_NAME, MAX_HR, KCAL, ELEVATION_M FROM SPORT_SESSIONS WHERE ID = ? AND USER_ID = ?",
                b(id, user.id()), rs -> session(rs, null));
        if (s == null) throw new NotFoundException();
        List<SetReq> sets = db.query("SELECT EXERCISE, SET_NO, REPS, WEIGHT_KG, DURATION_SEC FROM SPORT_SETS WHERE SESSION_ID = ? AND USER_ID = ? ORDER BY EXERCISE, SET_NO", b(id, user.id()),
                rs -> new SetReq(rs.getString(1), rs.getInt(2), i(rs, 3), rs.getBigDecimal(4), i(rs, 5)));
        return new Session(s.id(), s.date(), s.status(), s.type(), s.label(), s.subtype(), s.durationMin(), s.distanceKm(), s.paceSecPerKm(), s.avgHr(), s.rpe(), s.feeling(), s.techniques(), s.note(),
                s.routineId(), s.routineName(), sets, s.maxHr(), s.kcal(), s.elevationM());
    }

    @POST
    @Path("/sessions")
    @Transactional
    public Response create(@Valid SessionReq r) {
        UUID id = UUID.randomUUID();
        validate(r);
        String rn = routineName(r.routineId());
        db.update("INSERT INTO SPORT_SESSIONS (ID, USER_ID, SESSION_DATE, STATUS, TYPE, LABEL, SUBTYPE, DURATION_MIN, DISTANCE_KM, AVG_HR, RPE, FEELING, TECHNIQUES, NOTE, ROUTINE_ID, ROUTINE_NAME, MAX_HR, KCAL, ELEVATION_M) "
                + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", ps -> { ps.setBytes(1, Ids.toRaw(id)); ps.setBytes(2, Ids.toRaw(user.id())); bindSession(ps, 3, r, rn); });
        saveSets(id, r.sets());
        return Response.status(201).entity(session(id)).build();
    }

    @PUT
    @Path("/sessions/{id}")
    @Transactional
    public Session update(@PathParam("id") UUID id, @Valid SessionReq r) {
        validate(r);
        String rn = routineName(r.routineId());
        int n = db.update("UPDATE SPORT_SESSIONS SET SESSION_DATE = ?, STATUS = ?, TYPE = ?, LABEL = ?, SUBTYPE = ?, DURATION_MIN = ?, DISTANCE_KM = ?, AVG_HR = ?, RPE = ?, FEELING = ?, TECHNIQUES = ?, NOTE = ?, ROUTINE_ID = ?, ROUTINE_NAME = ?, MAX_HR = ?, KCAL = ?, ELEVATION_M = ? "
                + "WHERE ID = ? AND USER_ID = ?", ps -> { bindSession(ps, 1, r, rn); ps.setBytes(18, Ids.toRaw(id)); ps.setBytes(19, Ids.toRaw(user.id())); });
        if (n == 0) throw new NotFoundException();
        db.update("DELETE FROM SPORT_SETS WHERE SESSION_ID = ? AND USER_ID = ?", b(id, user.id()));
        saveSets(id, r.sets());
        return session(id);
    }

    @DELETE
    @Path("/sessions/{id}")
    public Response delete(@PathParam("id") UUID id) { return del("SPORT_SESSIONS", id); }

    /** Últimas series de un ejercicio en sesiones realizadas: sirve de referencia al entrenar. */
    @GET
    @Path("/exercises/last")
    public List<SetReq> last(@QueryParam("name") String name) {
        if (name == null || name.isBlank()) return List.of();
        LocalDate d = db.queryOne("SELECT MAX(s.SESSION_DATE) FROM SPORT_SETS x JOIN SPORT_SESSIONS s ON s.ID = x.SESSION_ID WHERE x.USER_ID = ? AND x.EXERCISE = ? AND s.STATUS = 'DONE'",
                b(user.id(), name.strip()), rs -> rs.getObject(1, LocalDate.class));
        if (d == null) return List.of();
        return db.query("SELECT x.EXERCISE, x.SET_NO, x.REPS, x.WEIGHT_KG, x.DURATION_SEC FROM SPORT_SETS x JOIN SPORT_SESSIONS s ON s.ID = x.SESSION_ID WHERE x.USER_ID = ? AND x.EXERCISE = ? AND s.STATUS = 'DONE' AND s.SESSION_DATE = ? ORDER BY x.SET_NO",
                b(user.id(), name.strip(), d), rs -> new SetReq(rs.getString(1), rs.getInt(2), i(rs, 3), rs.getBigDecimal(4), i(rs, 5)));
    }

    // ---------------- rutinas ----------------

    @GET
    @Path("/routines")
    public List<Routine> routines() {
        List<Routine> base = db.query("SELECT ID, NAME, KIND, NOTE FROM SPORT_ROUTINES WHERE USER_ID = ? ORDER BY NAME", b(user.id()), rs -> new Routine(Ids.fromRaw(rs.getBytes(1)), rs.getString(2), rs.getString(3), rs.getString(4), new ArrayList<>()));
        Map<UUID, List<ItemReq>> items = new LinkedHashMap<>();
        db.query("SELECT ROUTINE_ID, NAME, SETS, REPS, WEIGHT_KG, DURATION_SEC, DISTANCE_KM, REST_SEC, NOTE FROM SPORT_ROUTINE_ITEMS WHERE USER_ID = ? ORDER BY SORT_ORDER", b(user.id()), rs -> {
            items.computeIfAbsent(Ids.fromRaw(rs.getBytes(1)), k -> new ArrayList<>()).add(new ItemReq(rs.getString(2), i(rs, 3), i(rs, 4), rs.getBigDecimal(5), i(rs, 6), rs.getBigDecimal(7), i(rs, 8), rs.getString(9)));
            return null;
        });
        return base.stream().map(r -> new Routine(r.id(), r.name(), r.kind(), r.note(), items.getOrDefault(r.id(), List.of()))).toList();
    }

    @POST
    @Path("/routines")
    @Transactional
    public Response createRoutine(@Valid RoutineReq r) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO SPORT_ROUTINES (ID, USER_ID, NAME, KIND, NOTE) VALUES (?, ?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(id)); ps.setBytes(2, Ids.toRaw(user.id())); ps.setString(3, r.name().strip()); ps.setString(4, r.kind()); ps.setString(5, r.note());
        });
        saveItems(id, r.items());
        return Response.status(201).entity(routines().stream().filter(x -> x.id().equals(id)).findFirst().orElseThrow()).build();
    }

    @PUT
    @Path("/routines/{id}")
    @Transactional
    public Routine updateRoutine(@PathParam("id") UUID id, @Valid RoutineReq r) {
        int n = db.update("UPDATE SPORT_ROUTINES SET NAME = ?, KIND = ?, NOTE = ? WHERE ID = ? AND USER_ID = ?", ps -> {
            ps.setString(1, r.name().strip()); ps.setString(2, r.kind()); ps.setString(3, r.note()); ps.setBytes(4, Ids.toRaw(id)); ps.setBytes(5, Ids.toRaw(user.id()));
        });
        if (n == 0) throw new NotFoundException();
        db.update("DELETE FROM SPORT_ROUTINE_ITEMS WHERE ROUTINE_ID = ? AND USER_ID = ?", b(id, user.id()));
        saveItems(id, r.items());
        return routines().stream().filter(x -> x.id().equals(id)).findFirst().orElseThrow();
    }

    @DELETE
    @Path("/routines/{id}")
    public Response deleteRoutine(@PathParam("id") UUID id) { return del("SPORT_ROUTINES", id); }

    // ---------------- estadísticas ----------------

    @GET
    @Path("/stats")
    public Stats stats(@QueryParam("date") String date) {
        LocalDate today = date(date, LocalDate.now());
        LocalDate monday = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        List<Session> week = sessions(monday.toString(), monday.plusDays(6).toString(), null, "DONE");
        int bach = minutes(week.stream().filter(s -> "BACHATA".equals(s.type())).toList());
        List<Session> all = sessions("1900-01-01", today.toString(), null, "DONE");
        List<TypeMin> types = all.stream().collect(Collectors.groupingBy(s -> Arrays.asList(s.type(), "CUSTOM".equals(s.type()) ? s.label() : null))).entrySet().stream()
                .map(e -> new TypeMin(e.getKey().get(0), e.getKey().get(1), e.getValue().size(), minutes(e.getValue()), km(e.getValue())))
                .sorted(Comparator.comparingInt(TypeMin::minutes).reversed().thenComparing(TypeMin::type)).toList();
        List<YearSum> years = all.stream().collect(Collectors.groupingBy(s -> s.date().getYear(), TreeMap::new, Collectors.toList())).entrySet().stream()
                .map(e -> new YearSum(e.getKey(), e.getValue().size(), minutes(e.getValue()), km(e.getValue()))).toList();
        List<Integer> byDay = Arrays.stream(DayOfWeek.values()).map(d -> (int) all.stream().map(Session::date).distinct().filter(x -> x.getDayOfWeek() == d).count()).toList();
        Integer steps = db.queryOne("SELECT SUM(STEPS) FROM SPORT_SESSIONS WHERE USER_ID = ? AND STATUS = 'DONE' AND SESSION_DATE <= ?", b(user.id(), today), rs -> i(rs, 1));
        Total total = new Total(all.isEmpty() ? null : all.getLast().date(), all.size(), minutes(all), km(all), known(all, Session::kcal), known(all, Session::elevationM), steps);
        List<Best> bests = new ArrayList<>();
        for (int k : new int[] {1, 5, 10}) {
            String col = "BEST_" + k + "K_S";
            Best best = db.queryOne("SELECT " + col + ", SESSION_DATE FROM SPORT_SESSIONS WHERE USER_ID = ? AND TYPE = 'RUN' AND STATUS = 'DONE' AND SESSION_DATE <= ? AND " + col + " IS NOT NULL ORDER BY " + col + ", SESSION_DATE FETCH FIRST 1 ROWS ONLY",
                    b(user.id(), today), rs -> new Best(k * 1000, rs.getInt(1), rs.getObject(2, LocalDate.class)));
            if (best != null) bests.add(best);
        }
        List<RunPoint> runs = all.stream().filter(s -> "RUN".equals(s.type()) && s.durationMin() != null)
                .map(s -> new RunPoint(s.date(), s.distanceKm(), s.durationMin(), s.paceSecPerKm())).sorted((x, y) -> x.date().compareTo(y.date())).toList();
        RunPoint longest = runs.stream().filter(r -> r.distanceKm() != null).max((x, y) -> x.distanceKm().compareTo(y.distanceKm())).orElse(null);
        RunPoint fastest = runs.stream().filter(r -> r.paceSecPerKm() != null && r.distanceKm() != null && r.distanceKm().compareTo(BigDecimal.ONE) >= 0).min((x, y) -> Integer.compare(x.paceSecPerKm(), y.paceSecPerKm())).orElse(null);
        Map<String, List<ExPoint>> strength = new LinkedHashMap<>();
        db.query("SELECT x.EXERCISE, s.SESSION_DATE, MAX(x.WEIGHT_KG), SUM(COALESCE(x.REPS, 0) * COALESCE(x.WEIGHT_KG, 0)), COUNT(*) FROM SPORT_SETS x JOIN SPORT_SESSIONS s ON s.ID = x.SESSION_ID "
                + "WHERE x.USER_ID = ? AND s.STATUS = 'DONE' GROUP BY x.EXERCISE, s.SESSION_DATE ORDER BY x.EXERCISE, s.SESSION_DATE", b(user.id()), rs -> {
            strength.computeIfAbsent(rs.getString(1), k -> new ArrayList<>()).add(new ExPoint(rs.getObject(2, LocalDate.class), rs.getBigDecimal(3), rs.getBigDecimal(4).setScale(0, RoundingMode.HALF_UP), rs.getInt(5)));
            return null;
        });
        LocalDate next = db.queryOne("SELECT MIN(SESSION_DATE) FROM SPORT_SESSIONS WHERE USER_ID = ? AND STATUS = 'PLANNED' AND SESSION_DATE >= ?", b(user.id(), today), rs -> rs.getObject(1, LocalDate.class));
        return new Stats(monday, week.size(), minutes(week), km(week), (int) week.stream().filter(s -> "STRENGTH".equals(s.type())).count(), BigDecimal.valueOf(bach).divide(BigDecimal.valueOf(60), 1, RoundingMode.HALF_UP),
                types, runs, longest, fastest, strength, next, total, years, byDay, bests);
    }

    // ---------------- utilidades ----------------

    private static int minutes(List<Session> l) { return l.stream().mapToInt(s -> s.durationMin() == null ? 0 : s.durationMin()).sum(); }

    private static BigDecimal km(List<Session> l) { return l.stream().map(Session::distanceKm).filter(Objects::nonNull).reduce(BigDecimal.ZERO, BigDecimal::add); }

    private static Integer known(List<Session> l, Function<Session, Integer> f) { return l.stream().map(f).filter(Objects::nonNull).reduce(Integer::sum).orElse(null); }

    private void validate(SessionReq r) {
        if ("DONE".equals(r.status()) && r.durationMin() == null && !"STRENGTH".equals(r.type())) throw new IllegalArgumentException("Indica la duración de lo realizado.");
        if ("CUSTOM".equals(r.type()) && (r.label() == null || r.label().isBlank())) throw new IllegalArgumentException("Pon nombre a la actividad.");
    }

    private String routineName(UUID routineId) {
        if (routineId == null) return null;
        String n = db.queryOne("SELECT NAME FROM SPORT_ROUTINES WHERE ID = ? AND USER_ID = ?", b(routineId, user.id()), rs -> rs.getString(1));
        if (n == null) throw new NotFoundException();
        return n;
    }

    private void saveSets(UUID session, List<SetReq> sets) {
        if (sets == null) return;
        for (SetReq s : sets) {
            db.update("INSERT INTO SPORT_SETS (USER_ID, SESSION_ID, EXERCISE, SET_NO, REPS, WEIGHT_KG, DURATION_SEC) VALUES (?, ?, ?, ?, ?, ?, ?)", ps -> {
                ps.setBytes(1, Ids.toRaw(user.id())); ps.setBytes(2, Ids.toRaw(session)); ps.setString(3, s.exercise().strip()); ps.setInt(4, s.setNo());
                if (s.reps() == null) ps.setNull(5, java.sql.Types.INTEGER); else ps.setInt(5, s.reps());
                ps.setBigDecimal(6, s.weightKg());
                if (s.durationSec() == null) ps.setNull(7, java.sql.Types.INTEGER); else ps.setInt(7, s.durationSec());
            });
        }
    }

    private void saveItems(UUID routine, List<ItemReq> items) {
        int order = 0;
        for (ItemReq it : items) {
            int o = ++order;
            db.update("INSERT INTO SPORT_ROUTINE_ITEMS (USER_ID, ROUTINE_ID, SORT_ORDER, NAME, SETS, REPS, WEIGHT_KG, DURATION_SEC, DISTANCE_KM, REST_SEC, NOTE) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", ps -> {
                ps.setBytes(1, Ids.toRaw(user.id())); ps.setBytes(2, Ids.toRaw(routine)); ps.setInt(3, o); ps.setString(4, it.name().strip());
                nullable(ps, 5, it.sets()); nullable(ps, 6, it.reps()); ps.setBigDecimal(7, it.weightKg()); nullable(ps, 8, it.durationSec()); ps.setBigDecimal(9, it.distanceKm()); nullable(ps, 10, it.restSec()); ps.setString(11, it.note());
            });
        }
    }

    private static void nullable(java.sql.PreparedStatement ps, int k, Integer v) throws SQLException {
        if (v == null) ps.setNull(k, java.sql.Types.INTEGER); else ps.setInt(k, v);
    }

    private static void bindSession(java.sql.PreparedStatement ps, int k, SessionReq r, String routineName) throws SQLException {
        ps.setObject(k++, r.date()); ps.setString(k++, r.status()); ps.setString(k++, r.type()); ps.setString(k++, r.label()); ps.setString(k++, r.subtype());
        nullable(ps, k++, r.durationMin()); ps.setBigDecimal(k++, r.distanceKm()); nullable(ps, k++, r.avgHr()); nullable(ps, k++, r.rpe());
        ps.setString(k++, r.feeling()); ps.setString(k++, r.techniques()); ps.setString(k++, r.note());
        ps.setBytes(k++, r.routineId() == null ? null : Ids.toRaw(r.routineId())); ps.setString(k++, routineName);
        nullable(ps, k++, r.maxHr()); nullable(ps, k++, r.kcal()); nullable(ps, k, r.elevationM());
    }

    /** Ritmo en segundos por km a partir de distancia y duración; null si falta alguno (no se inventa). */
    static Integer pace(Integer minutes, BigDecimal km) {
        if (minutes == null || km == null || km.signum() <= 0) return null;
        return BigDecimal.valueOf(minutes * 60L).divide(km, 0, RoundingMode.HALF_UP).intValue();
    }

    private static Session session(java.sql.ResultSet rs, List<SetReq> sets) throws SQLException {
        Integer dur = i(rs, 7);
        BigDecimal km = rs.getBigDecimal(8);
        return new Session(Ids.fromRaw(rs.getBytes(1)), rs.getObject(2, LocalDate.class), rs.getString(3), rs.getString(4), rs.getString(5), rs.getString(6), dur, km, "RUN".equals(rs.getString(4)) || "WALK".equals(rs.getString(4)) ? pace(dur, km) : null,
                i(rs, 9), i(rs, 10), rs.getString(11), rs.getString(12), rs.getString(13), rs.getBytes(14) == null ? null : Ids.fromRaw(rs.getBytes(14)), rs.getString(15), sets, i(rs, 16), i(rs, 17), i(rs, 18));
    }

    private Response del(String table, UUID id) {
        int n = db.update("DELETE FROM " + table + " WHERE ID = ? AND USER_ID = ?", b(id, user.id()));
        if (n == 0) throw new NotFoundException();
        return Response.noContent().build();
    }

    private static Integer i(java.sql.ResultSet rs, int k) throws SQLException {
        int v = rs.getInt(k);
        return rs.wasNull() ? null : v;
    }

    private static Db.Binder b(Object... args) {
        return ps -> {
            int k = 1;
            for (Object a : args) { if (a instanceof UUID u) ps.setBytes(k++, Ids.toRaw(u)); else ps.setObject(k++, a); }
        };
    }

    private static LocalDate date(String s, LocalDate def) {
        try { return s == null || s.isBlank() ? def : LocalDate.parse(s); } catch (DateTimeParseException e) { throw new IllegalArgumentException("Fecha no válida (use AAAA-MM-DD)."); }
    }
}
