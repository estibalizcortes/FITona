package es.fitona.app.health;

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
import java.time.LocalTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Diario personal de salud: cómo me encuentro, síntomas, medicación y tomas, sueño, mediciones, citas e historial. Es un cuaderno:
 * no diagnostica, no recomienda tratamientos ni dosis y no presenta coincidencias como causas. Todo es de la persona autenticada.
 */
@Path("/api/v1/health")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class HealthResource {

    private static final String HHMM = "([01]\\d|2[0-3]):[0-5]\\d";

    public record Daily(LocalDate date, Integer general, Integer mood, Integer energy, Integer stress, Integer sleepQuality, String note) {}

    public record DailyReq(@NotNull LocalDate date, @Min(1) @Max(5) Integer general, @Min(1) @Max(5) Integer mood, @Min(1) @Max(5) Integer energy,
                           @Min(1) @Max(5) Integer stress, @Min(1) @Max(5) Integer sleepQuality, @Size(max = 500) String note) {}

    public record Symptom(UUID id, LocalDate date, String time, String name, int intensity, Integer durationMin, String location, String factors, String note) {}

    public record SymptomReq(@NotNull LocalDate date, @Pattern(regexp = HHMM) String time, @NotBlank @Size(max = 80) String name, @Min(1) @Max(10) int intensity,
                             @Min(1) @Max(5000) Integer durationMin, @Size(max = 80) String location, @Size(max = 300) String factors, @Size(max = 500) String note) {}

    public record SymptomStat(String name, int days, int entries, double avgIntensity) {}

    public record Med(UUID id, String name, String dose, String frequency, String schedule, LocalDate startDate, LocalDate endDate, String reason, boolean active) {}

    public record MedReq(@NotBlank @Size(max = 120) String name, @Size(max = 120) String dose, @Size(max = 120) String frequency,
                         @Pattern(regexp = "^$|" + HHMM + "(," + HHMM + "){0,7}$") String schedule, LocalDate startDate, LocalDate endDate, @Size(max = 200) String reason, Boolean active) {}

    /** {@code status}: TAKEN, MISSED, PENDING (hoy o futuro, aún sin marcar) o NOT_RECORDED (día pasado sin marcar). */
    public record Slot(UUID medId, String name, String dose, String time, String status) {}

    public record IntakeReq(@NotNull UUID medId, @NotNull LocalDate date, @NotNull @Pattern(regexp = HHMM) String time, @Pattern(regexp = "TAKEN|MISSED|CLEAR") String status) {}

    public record Sleep(LocalDate date, String bed, String wake, int minutes, Integer quality, Integer awakenings, String note) {}

    public record SleepReq(@NotNull LocalDate date, @NotNull @Pattern(regexp = HHMM) String bed, @NotNull @Pattern(regexp = HHMM) String wake, @Min(1) @Max(5) Integer quality,
                           @Min(0) @Max(30) Integer awakenings, @Size(max = 300) String note) {}

    public record Measure(UUID id, LocalDate date, String kind, String label, BigDecimal value, BigDecimal value2, String unit, String note) {}

    public record MeasureReq(@NotNull LocalDate date, @NotNull @Pattern(regexp = "WEIGHT|TEMPERATURE|HEART_RATE|BLOOD_PRESSURE|CUSTOM") String kind, @Size(max = 60) String label,
                             @NotNull @DecimalMin("0") @DecimalMax("99999") BigDecimal value, @DecimalMin("0") @DecimalMax("99999") BigDecimal value2,
                             @NotBlank @Size(max = 16) String unit, @Size(max = 300) String note) {}

    public record Appt(UUID id, LocalDate date, String time, String specialty, String provider, String reason, String questions, String result, LocalDate nextReview, boolean done) {}

    public record ApptReq(@NotNull LocalDate date, @Pattern(regexp = "^$|" + HHMM) String time, @NotBlank @Size(max = 80) String specialty, @Size(max = 120) String provider,
                          @Size(max = 300) String reason, @Size(max = 1000) String questions, @Size(max = 1000) String result, LocalDate nextReview, Boolean done) {}

    public record Rec(UUID id, String kind, String title, String detail, LocalDate date) {}

    public record RecReq(@NotNull @Pattern(regexp = "DIAGNOSIS|ALLERGY|HISTORY|TREATMENT|REVIEW|TEST|NOTE") String kind, @NotBlank @Size(max = 160) String title,
                         @Size(max = 1500) String detail, LocalDate date) {}

    public record Report(String text) {}

    public record Period(UUID id, LocalDate start, LocalDate end, String note) {}

    public record PeriodReq(@NotNull LocalDate startDate, LocalDate endDate, @Size(max = 500) String note) {}

    /** {@code predictedNext} es una PREVISIÓN calculada con la media de tus ciclos anotados (mínimo 3): no es anticonceptivo ni dato clínico. */
    public record Cycle(boolean enabled, List<Period> periods, Integer avgCycleDays, LocalDate predictedNext, String disclaimer) {}

    public record SettingsReq(boolean cycleEnabled) {}

    @Inject
    Db db;

    @Inject
    CurrentUser user;

    // ---------------- hoy ----------------

    @GET
    @Path("/daily")
    public Daily daily(@QueryParam("date") String date) {
        LocalDate d = date(date, LocalDate.now());
        Daily r = db.queryOne("SELECT GENERAL, MOOD, ENERGY, STRESS, SLEEP_QUALITY, NOTE FROM HEALTH_DAILY WHERE USER_ID = ? AND LOG_DATE = ?", b(user.id(), d),
                rs -> new Daily(d, i(rs, 1), i(rs, 2), i(rs, 3), i(rs, 4), i(rs, 5), rs.getString(6)));
        return r == null ? new Daily(d, null, null, null, null, null, null) : r;
    }

    @PUT
    @Path("/daily")
    @Transactional
    public Daily saveDaily(@Valid DailyReq r) {
        db.update("DELETE FROM HEALTH_DAILY WHERE USER_ID = ? AND LOG_DATE = ?", b(user.id(), r.date()));
        db.update("INSERT INTO HEALTH_DAILY (USER_ID, LOG_DATE, GENERAL, MOOD, ENERGY, STRESS, SLEEP_QUALITY, NOTE) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(user.id())); ps.setObject(2, r.date());
            int k = 3;
            for (Integer v : new Integer[] {r.general(), r.mood(), r.energy(), r.stress(), r.sleepQuality()}) { if (v == null) ps.setNull(k++, java.sql.Types.INTEGER); else ps.setInt(k++, v); }
            ps.setString(8, r.note());
        });
        return daily(r.date().toString());
    }

    // ---------------- síntomas ----------------

    @GET
    @Path("/symptoms")
    public List<Symptom> symptoms(@QueryParam("from") String from, @QueryParam("to") String to) {
        LocalDate t = date(to, LocalDate.now());
        LocalDate f = date(from, t.minusDays(29));
        return db.query("SELECT ID, LOG_DATE, LOG_TIME, NAME, INTENSITY, DURATION_MIN, LOCATION, FACTORS, NOTE FROM HEALTH_SYMPTOMS WHERE USER_ID = ? AND LOG_DATE BETWEEN ? AND ? "
                + "ORDER BY LOG_DATE DESC, LOG_TIME DESC", b(user.id(), f, t), rs -> new Symptom(id(rs, 1), rs.getObject(2, LocalDate.class), rs.getString(3), rs.getString(4), rs.getInt(5),
                i(rs, 6), rs.getString(7), rs.getString(8), rs.getString(9)));
    }

    @POST
    @Path("/symptoms")
    public Response addSymptom(@Valid SymptomReq r) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO HEALTH_SYMPTOMS (ID, USER_ID, LOG_DATE, LOG_TIME, NAME, INTENSITY, DURATION_MIN, LOCATION, FACTORS, NOTE) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(id)); ps.setBytes(2, Ids.toRaw(user.id())); bindSymptom(ps, 3, r);
        });
        return Response.status(201).entity(oneSymptom(id)).build();
    }

    @PUT
    @Path("/symptoms/{id}")
    public Symptom updateSymptom(@PathParam("id") UUID id, @Valid SymptomReq r) {
        int n = db.update("UPDATE HEALTH_SYMPTOMS SET LOG_DATE = ?, LOG_TIME = ?, NAME = ?, INTENSITY = ?, DURATION_MIN = ?, LOCATION = ?, FACTORS = ?, NOTE = ? WHERE ID = ? AND USER_ID = ?", ps -> {
            bindSymptom(ps, 1, r); ps.setBytes(9, Ids.toRaw(id)); ps.setBytes(10, Ids.toRaw(user.id()));
        });
        if (n == 0) throw new NotFoundException();
        return oneSymptom(id);
    }

    @DELETE
    @Path("/symptoms/{id}")
    public Response deleteSymptom(@PathParam("id") UUID id) { return del("HEALTH_SYMPTOMS", id); }

    @GET
    @Path("/symptoms/summary")
    public List<SymptomStat> symptomSummary(@QueryParam("from") String from, @QueryParam("to") String to) {
        LocalDate t = date(to, LocalDate.now());
        LocalDate f = date(from, t.minusDays(29));
        return db.query("SELECT NAME, COUNT(DISTINCT LOG_DATE), COUNT(*), AVG(INTENSITY) FROM HEALTH_SYMPTOMS WHERE USER_ID = ? AND LOG_DATE BETWEEN ? AND ? GROUP BY NAME ORDER BY COUNT(*) DESC",
                b(user.id(), f, t), rs -> new SymptomStat(rs.getString(1), rs.getInt(2), rs.getInt(3), Math.round(rs.getDouble(4) * 10) / 10.0));
    }

    // ---------------- medicación ----------------

    @GET
    @Path("/meds")
    public List<Med> meds(@QueryParam("state") String state) {
        return db.query("SELECT ID, NAME, DOSE, FREQUENCY, SCHEDULE, START_DATE, END_DATE, REASON, ACTIVE FROM HEALTH_MEDS WHERE USER_ID = ?" + ("all".equals(state) ? "" : " AND ACTIVE = 1")
                + " ORDER BY ACTIVE DESC, NAME", b(user.id()), HealthResource::med);
    }

    @POST
    @Path("/meds")
    public Response addMed(@Valid MedReq r) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO HEALTH_MEDS (ID, USER_ID, NAME, DOSE, FREQUENCY, SCHEDULE, START_DATE, END_DATE, REASON, ACTIVE) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(id)); ps.setBytes(2, Ids.toRaw(user.id())); bindMed(ps, 3, r); ps.setInt(10, Boolean.FALSE.equals(r.active()) ? 0 : 1);
        });
        return Response.status(201).entity(oneMed(id)).build();
    }

    @PUT
    @Path("/meds/{id}")
    public Med updateMed(@PathParam("id") UUID id, @Valid MedReq r) {
        int n = db.update("UPDATE HEALTH_MEDS SET NAME = ?, DOSE = ?, FREQUENCY = ?, SCHEDULE = ?, START_DATE = ?, END_DATE = ?, REASON = ?, ACTIVE = ? WHERE ID = ? AND USER_ID = ?", ps -> {
            bindMed(ps, 1, r); ps.setInt(8, Boolean.FALSE.equals(r.active()) ? 0 : 1); ps.setBytes(9, Ids.toRaw(id)); ps.setBytes(10, Ids.toRaw(user.id()));
        });
        if (n == 0) throw new NotFoundException();
        return oneMed(id);
    }

    /** Tomas previstas de un día según los horarios que la persona escribió (no se inventa ninguno). */
    @GET
    @Path("/meds/day")
    public List<Slot> medDay(@QueryParam("date") String date) {
        LocalDate d = date(date, LocalDate.now());
        Map<String, String> taken = new LinkedHashMap<>();
        db.query("SELECT MED_ID, SLOT_TIME, STATUS FROM HEALTH_INTAKES WHERE USER_ID = ? AND INTAKE_DATE = ?", b(user.id(), d), rs -> { taken.put(Ids.fromRaw(rs.getBytes(1)) + "|" + rs.getString(2), rs.getString(3)); return null; });
        List<Slot> out = new ArrayList<>();
        for (Med m : meds(null)) {
            if ((m.startDate() != null && d.isBefore(m.startDate())) || (m.endDate() != null && d.isAfter(m.endDate())) || m.schedule() == null || m.schedule().isBlank()) continue;
            for (String t : m.schedule().split(",")) {
                String st = taken.get(m.id() + "|" + t);
                out.add(new Slot(m.id(), m.name(), m.dose(), t, st != null ? st : d.isBefore(LocalDate.now()) ? "NOT_RECORDED" : "PENDING"));
            }
        }
        out.sort((a, c) -> a.time().compareTo(c.time()));
        return out;
    }

    @PUT
    @Path("/intakes")
    @Transactional
    public List<Slot> intake(@Valid IntakeReq r) {
        oneMed(r.medId());
        db.update("DELETE FROM HEALTH_INTAKES WHERE USER_ID = ? AND MED_ID = ? AND INTAKE_DATE = ? AND SLOT_TIME = ?", b(user.id(), r.medId(), r.date(), r.time()));
        if (r.status() != null && !"CLEAR".equals(r.status())) {
            db.update("INSERT INTO HEALTH_INTAKES (USER_ID, MED_ID, INTAKE_DATE, SLOT_TIME, STATUS) VALUES (?, ?, ?, ?, ?)", ps -> {
                ps.setBytes(1, Ids.toRaw(user.id())); ps.setBytes(2, Ids.toRaw(r.medId())); ps.setObject(3, r.date()); ps.setString(4, r.time()); ps.setString(5, r.status());
            });
        }
        return medDay(r.date().toString());
    }

    // ---------------- sueño ----------------

    @GET
    @Path("/sleep")
    public List<Sleep> sleep(@QueryParam("from") String from, @QueryParam("to") String to) {
        LocalDate t = date(to, LocalDate.now());
        LocalDate f = date(from, t.minusDays(29));
        return db.query("SELECT SLEEP_DATE, BED_TIME, WAKE_TIME, MINUTES, QUALITY, AWAKENINGS, NOTE FROM HEALTH_SLEEP WHERE USER_ID = ? AND SLEEP_DATE BETWEEN ? AND ? ORDER BY SLEEP_DATE DESC",
                b(user.id(), f, t), rs -> new Sleep(rs.getObject(1, LocalDate.class), rs.getString(2), rs.getString(3), rs.getInt(4), i(rs, 5), i(rs, 6), rs.getString(7)));
    }

    /** Duración = de acostarse a levantarse, también cruzando la medianoche (23:30→07:00 = 7 h 30). */
    @PUT
    @Path("/sleep")
    @Transactional
    public Sleep saveSleep(@Valid SleepReq r) {
        int bed = LocalTime.parse(r.bed()).toSecondOfDay() / 60;
        int wake = LocalTime.parse(r.wake()).toSecondOfDay() / 60;
        int minutes = ((wake - bed) % 1440 + 1440) % 1440;
        if (minutes == 0) throw new IllegalArgumentException("La hora de acostarse y la de levantarse no pueden ser la misma.");
        db.update("DELETE FROM HEALTH_SLEEP WHERE USER_ID = ? AND SLEEP_DATE = ?", b(user.id(), r.date()));
        db.update("INSERT INTO HEALTH_SLEEP (USER_ID, SLEEP_DATE, BED_TIME, WAKE_TIME, MINUTES, QUALITY, AWAKENINGS, NOTE) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(user.id())); ps.setObject(2, r.date()); ps.setString(3, r.bed()); ps.setString(4, r.wake()); ps.setInt(5, minutes);
            if (r.quality() == null) ps.setNull(6, java.sql.Types.INTEGER); else ps.setInt(6, r.quality());
            if (r.awakenings() == null) ps.setNull(7, java.sql.Types.INTEGER); else ps.setInt(7, r.awakenings());
            ps.setString(8, r.note());
        });
        return new Sleep(r.date(), r.bed(), r.wake(), minutes, r.quality(), r.awakenings(), r.note());
    }

    @DELETE
    @Path("/sleep")
    public Response deleteSleep(@QueryParam("date") String date) {
        int n = db.update("DELETE FROM HEALTH_SLEEP WHERE USER_ID = ? AND SLEEP_DATE = ?", b(user.id(), date(date, LocalDate.now())));
        if (n == 0) throw new NotFoundException();
        return Response.noContent().build();
    }

    // ---------------- mediciones ----------------

    @GET
    @Path("/measures")
    public List<Measure> measures(@QueryParam("kind") String kind, @QueryParam("from") String from, @QueryParam("to") String to) {
        LocalDate t = date(to, LocalDate.now());
        LocalDate f = date(from, t.minusDays(364));
        List<Object> a = new ArrayList<>(List.of(user.id(), f, t));
        String sql = "SELECT ID, MEASURE_DATE, KIND, LABEL, VALUE1, VALUE2, UNIT, NOTE FROM HEALTH_MEASURES WHERE USER_ID = ? AND MEASURE_DATE BETWEEN ? AND ?";
        if (kind != null && kind.matches("WEIGHT|TEMPERATURE|HEART_RATE|BLOOD_PRESSURE|CUSTOM")) { sql += " AND KIND = ?"; a.add(kind); }
        return db.query(sql + " ORDER BY MEASURE_DATE DESC, ID", b(a.toArray()), rs -> new Measure(id(rs, 1), rs.getObject(2, LocalDate.class), rs.getString(3), rs.getString(4), rs.getBigDecimal(5),
                rs.getBigDecimal(6), rs.getString(7), rs.getString(8)));
    }

    @POST
    @Path("/measures")
    public Response addMeasure(@Valid MeasureReq r) {
        if ("BLOOD_PRESSURE".equals(r.kind()) && r.value2() == null) throw new IllegalArgumentException("La tensión necesita sistólica y diastólica.");
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO HEALTH_MEASURES (ID, USER_ID, MEASURE_DATE, KIND, LABEL, VALUE1, VALUE2, UNIT, NOTE) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(id)); ps.setBytes(2, Ids.toRaw(user.id())); ps.setObject(3, r.date()); ps.setString(4, r.kind()); ps.setString(5, r.label());
            ps.setBigDecimal(6, r.value()); ps.setBigDecimal(7, r.value2()); ps.setString(8, r.unit().strip()); ps.setString(9, r.note());
        });
        return Response.status(201).entity(measures(null, r.date().toString(), r.date().toString()).stream().filter(m -> m.id().equals(id)).findFirst().orElseThrow()).build();
    }

    @DELETE
    @Path("/measures/{id}")
    public Response deleteMeasure(@PathParam("id") UUID id) { return del("HEALTH_MEASURES", id); }

    /** Último peso registrado, para reutilizarlo en Comida sin escribirlo dos veces. */
    @GET
    @Path("/measures/latest-weight")
    public Response latestWeight() {
        Measure m = measures("WEIGHT", null, null).stream().findFirst().orElse(null);
        return m == null ? Response.noContent().build() : Response.ok(m).build();
    }

    // ---------------- citas e historial ----------------

    @GET
    @Path("/appts")
    public List<Appt> appts(@QueryParam("state") String state) {
        String where = "done".equals(state) ? " AND DONE = 1 ORDER BY APPT_DATE DESC" : "all".equals(state) ? " ORDER BY APPT_DATE DESC" : " AND DONE = 0 ORDER BY APPT_DATE";
        return db.query("SELECT ID, APPT_DATE, APPT_TIME, SPECIALTY, PROVIDER, REASON, QUESTIONS, RESULT, NEXT_REVIEW, DONE FROM HEALTH_APPTS WHERE USER_ID = ?" + where, b(user.id()), HealthResource::appt);
    }

    @POST
    @Path("/appts")
    public Response addAppt(@Valid ApptReq r) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO HEALTH_APPTS (ID, USER_ID, APPT_DATE, APPT_TIME, SPECIALTY, PROVIDER, REASON, QUESTIONS, RESULT, NEXT_REVIEW, DONE) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(id)); ps.setBytes(2, Ids.toRaw(user.id())); bindAppt(ps, 3, r);
        });
        return Response.status(201).entity(appts("all").stream().filter(a -> a.id().equals(id)).findFirst().orElseThrow()).build();
    }

    @PUT
    @Path("/appts/{id}")
    public Appt updateAppt(@PathParam("id") UUID id, @Valid ApptReq r) {
        int n = db.update("UPDATE HEALTH_APPTS SET APPT_DATE = ?, APPT_TIME = ?, SPECIALTY = ?, PROVIDER = ?, REASON = ?, QUESTIONS = ?, RESULT = ?, NEXT_REVIEW = ?, DONE = ? WHERE ID = ? AND USER_ID = ?", ps -> {
            bindAppt(ps, 1, r); ps.setBytes(10, Ids.toRaw(id)); ps.setBytes(11, Ids.toRaw(user.id()));
        });
        if (n == 0) throw new NotFoundException();
        return appts("all").stream().filter(a -> a.id().equals(id)).findFirst().orElseThrow();
    }

    @DELETE
    @Path("/appts/{id}")
    public Response deleteAppt(@PathParam("id") UUID id) { return del("HEALTH_APPTS", id); }

    @GET
    @Path("/records")
    public List<Rec> records() {
        return db.query("SELECT ID, KIND, TITLE, DETAIL, REC_DATE FROM HEALTH_RECORDS WHERE USER_ID = ? ORDER BY KIND, REC_DATE DESC", b(user.id()),
                rs -> new Rec(id(rs, 1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getObject(5, LocalDate.class)));
    }

    @POST
    @Path("/records")
    public Response addRecord(@Valid RecReq r) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO HEALTH_RECORDS (ID, USER_ID, KIND, TITLE, DETAIL, REC_DATE) VALUES (?, ?, ?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(id)); ps.setBytes(2, Ids.toRaw(user.id())); ps.setString(3, r.kind()); ps.setString(4, r.title().strip()); ps.setString(5, r.detail()); ps.setObject(6, r.date());
        });
        return Response.status(201).entity(records().stream().filter(x -> x.id().equals(id)).findFirst().orElseThrow()).build();
    }

    @DELETE
    @Path("/records/{id}")
    public Response deleteRecord(@PathParam("id") UUID id) { return del("HEALTH_RECORDS", id); }

    // ---------------- estadísticas e informe ----------------

    /** Texto para llevar a una consulta: solo lo registrado en el intervalo, sin conclusiones médicas. */
    @GET
    @Path("/report")
    public Report report(@QueryParam("from") String from, @QueryParam("to") String to) {
        LocalDate t = date(to, LocalDate.now());
        LocalDate f = date(from, t.minusDays(29));
        if (f.isAfter(t) || f.plusDays(366).isBefore(t)) throw new IllegalArgumentException("El intervalo debe ir de 1 a 366 días.");
        StringBuilder sb = new StringBuilder("Informe personal de salud (anotado por mí en FITona)\nDel " + f + " al " + t + "\n");
        sb.append("Son datos que he anotado yo; no son mediciones clínicas ni un diagnóstico.\n\nSÍNTOMAS\n");
        List<SymptomStat> stats = symptomSummary(f.toString(), t.toString());
        if (stats.isEmpty()) sb.append("- Sin síntomas anotados.\n");
        for (SymptomStat s : stats) sb.append("- ").append(s.name()).append(": ").append(s.entries()).append(" veces en ").append(s.days()).append(" días, intensidad media ").append(s.avgIntensity()).append("/10\n");
        sb.append("\nMEDICACIÓN ANOTADA\n");
        List<Med> ms = meds("all");
        if (ms.isEmpty()) sb.append("- Sin medicación anotada.\n");
        for (Med m : ms) {
            int[] c = db.queryOne("SELECT SUM(CASE WHEN STATUS = 'TAKEN' THEN 1 ELSE 0 END), SUM(CASE WHEN STATUS = 'MISSED' THEN 1 ELSE 0 END) FROM HEALTH_INTAKES WHERE USER_ID = ? AND MED_ID = ? AND INTAKE_DATE BETWEEN ? AND ?",
                    b(user.id(), m.id(), f, t), rs -> new int[] {rs.getInt(1), rs.getInt(2)});
            sb.append("- ").append(m.name()).append(m.dose() == null ? "" : " · " + m.dose()).append(m.frequency() == null ? "" : " · " + m.frequency()).append(m.active() ? "" : " (finalizada)")
                    .append(": tomas marcadas ").append(c[0]).append(", no realizadas ").append(c[1]).append("\n");
        }
        sb.append("\nSUEÑO (anotado a mano)\n");
        List<Sleep> sl = sleep(f.toString(), t.toString());
        if (sl.isEmpty()) sb.append("- Sin registros de sueño.\n"); else sb.append("- Media: ").append(String.format(java.util.Locale.ROOT, "%.1f", sl.stream().mapToInt(Sleep::minutes).average().orElse(0) / 60)).append(" h en ").append(sl.size()).append(" noches\n");
        sb.append("\nMEDICIONES\n");
        List<Measure> me = measures(null, f.toString(), t.toString());
        if (me.isEmpty()) sb.append("- Sin mediciones.\n");
        for (Measure m : me) sb.append("- ").append(m.date()).append(" ").append(m.label() != null ? m.label() : m.kind()).append(": ").append(m.value().stripTrailingZeros().toPlainString())
                .append(m.value2() == null ? "" : "/" + m.value2().stripTrailingZeros().toPlainString()).append(" ").append(m.unit()).append("\n");
        List<String> co = coincidences(f, t);
        if (!co.isEmpty()) { sb.append("\nCOINCIDENCIAS OBSERVADAS (no implican causa)\n"); co.forEach(x -> sb.append("- ").append(x).append("\n")); }
        return new Report(sb.toString());
    }

    @GET
    @Path("/coincidences")
    public List<String> coincidencesApi(@QueryParam("from") String from, @QueryParam("to") String to) {
        LocalDate t = date(to, LocalDate.now());
        return coincidences(date(from, t.minusDays(29)), t);
    }

    /** Días con síntoma que además tuvieron poco sueño (<6 h): solo se cuenta la coincidencia, nunca se afirma una causa. */
    private List<String> coincidences(LocalDate f, LocalDate t) {
        List<LocalDate> shortNights = sleep(f.toString(), t.toString()).stream().filter(s -> s.minutes() < 360).map(Sleep::date).toList();
        List<String> out = new ArrayList<>();
        if (shortNights.isEmpty()) return out;
        Map<String, List<LocalDate>> days = new LinkedHashMap<>();
        for (Symptom s : symptoms(f.toString(), t.toString())) days.computeIfAbsent(s.name(), k -> new ArrayList<>()).add(s.date());
        days.forEach((name, ds) -> {
            long both = ds.stream().distinct().filter(shortNights::contains).count();
            if (both > 0) out.add("«" + name + "» coincidió con una noche de menos de 6 h en " + both + " de " + ds.stream().distinct().count() + " días con ese síntoma (hubo " + shortNights.size() + " noches cortas en el intervalo). Es solo una coincidencia anotada.");
        });
        return out;
    }

    // ---------------- ciclo menstrual (opcional) ----------------

    @GET
    @Path("/cycle")
    public Cycle cycle() {
        Integer on = db.queryOne("SELECT CYCLE_ENABLED FROM HEALTH_SETTINGS WHERE USER_ID = ?", b(user.id()), rs -> rs.getInt(1));
        boolean enabled = on != null && on == 1;
        List<Period> ps = enabled ? db.query("SELECT ID, START_DATE, END_DATE, NOTE FROM HEALTH_CYCLE WHERE USER_ID = ? ORDER BY START_DATE DESC", b(user.id()),
                rs -> new Period(id(rs, 1), rs.getObject(2, LocalDate.class), rs.getObject(3, LocalDate.class), rs.getString(4))) : List.of();
        Integer avg = null;
        LocalDate next = null;
        if (ps.size() >= 3) {
            List<Period> recent = ps.subList(0, Math.min(ps.size(), 7));
            long total = 0;
            for (int i = 0; i < recent.size() - 1; i++) total += java.time.temporal.ChronoUnit.DAYS.between(recent.get(i + 1).start(), recent.get(i).start());
            avg = (int) Math.round((double) total / (recent.size() - 1));
            if (avg >= 15 && avg <= 60) next = ps.get(0).start().plusDays(avg); else avg = null;
        }
        return new Cycle(enabled, ps, avg, next, "Los periodos son los que anotas tú. La fecha prevista es una estimación: no sirve como método anticonceptivo ni como información clínica.");
    }

    @PUT
    @Path("/settings")
    @Transactional
    public Cycle settings(@Valid SettingsReq r) {
        db.update("DELETE FROM HEALTH_SETTINGS WHERE USER_ID = ?", b(user.id()));
        db.update("INSERT INTO HEALTH_SETTINGS (USER_ID, CYCLE_ENABLED) VALUES (?, ?)", ps -> { ps.setBytes(1, Ids.toRaw(user.id())); ps.setInt(2, r.cycleEnabled() ? 1 : 0); });
        return cycle();
    }

    @POST
    @Path("/cycle")
    public Cycle addPeriod(@Valid PeriodReq r) {
        if (!cycle().enabled()) throw new jakarta.ws.rs.WebApplicationException("El seguimiento del ciclo no está activado.", 409);
        if (r.endDate() != null && r.endDate().isBefore(r.startDate())) throw new IllegalArgumentException("El final no puede ser anterior al inicio.");
        db.update("INSERT INTO HEALTH_CYCLE (USER_ID, START_DATE, END_DATE, NOTE) VALUES (?, ?, ?, ?)", ps -> { ps.setBytes(1, Ids.toRaw(user.id())); ps.setObject(2, r.startDate()); ps.setObject(3, r.endDate()); ps.setString(4, r.note()); });
        return cycle();
    }

    @DELETE
    @Path("/cycle/{id}")
    public Response deletePeriod(@PathParam("id") UUID id) { return del("HEALTH_CYCLE", id); }

    // ---------------- utilidades ----------------

    private Response del(String table, UUID id) {
        int n = db.update("DELETE FROM " + table + " WHERE ID = ? AND USER_ID = ?", b(id, user.id()));
        if (n == 0) throw new NotFoundException();
        return Response.noContent().build();
    }

    private Symptom oneSymptom(UUID id) {
        Symptom s = db.queryOne("SELECT ID, LOG_DATE, LOG_TIME, NAME, INTENSITY, DURATION_MIN, LOCATION, FACTORS, NOTE FROM HEALTH_SYMPTOMS WHERE ID = ? AND USER_ID = ?", b(id, user.id()),
                rs -> new Symptom(id(rs, 1), rs.getObject(2, LocalDate.class), rs.getString(3), rs.getString(4), rs.getInt(5), i(rs, 6), rs.getString(7), rs.getString(8), rs.getString(9)));
        if (s == null) throw new NotFoundException();
        return s;
    }

    private Med oneMed(UUID id) {
        Med m = db.queryOne("SELECT ID, NAME, DOSE, FREQUENCY, SCHEDULE, START_DATE, END_DATE, REASON, ACTIVE FROM HEALTH_MEDS WHERE ID = ? AND USER_ID = ?", b(id, user.id()), HealthResource::med);
        if (m == null) throw new NotFoundException();
        return m;
    }

    private static void bindSymptom(java.sql.PreparedStatement ps, int k, SymptomReq r) throws SQLException {
        ps.setObject(k++, r.date()); ps.setString(k++, r.time()); ps.setString(k++, r.name().strip()); ps.setInt(k++, r.intensity());
        if (r.durationMin() == null) ps.setNull(k++, java.sql.Types.INTEGER); else ps.setInt(k++, r.durationMin());
        ps.setString(k++, r.location()); ps.setString(k++, r.factors()); ps.setString(k, r.note());
    }

    private static void bindMed(java.sql.PreparedStatement ps, int k, MedReq r) throws SQLException {
        ps.setString(k++, r.name().strip()); ps.setString(k++, r.dose()); ps.setString(k++, r.frequency()); ps.setString(k++, r.schedule() == null || r.schedule().isBlank() ? null : r.schedule());
        ps.setObject(k++, r.startDate()); ps.setObject(k++, r.endDate()); ps.setString(k, r.reason());
    }

    private static void bindAppt(java.sql.PreparedStatement ps, int k, ApptReq r) throws SQLException {
        ps.setObject(k++, r.date()); ps.setString(k++, r.time() == null || r.time().isBlank() ? null : r.time()); ps.setString(k++, r.specialty().strip()); ps.setString(k++, r.provider());
        ps.setString(k++, r.reason()); ps.setString(k++, r.questions()); ps.setString(k++, r.result()); ps.setObject(k++, r.nextReview()); ps.setInt(k, Boolean.TRUE.equals(r.done()) ? 1 : 0);
    }

    private static Med med(java.sql.ResultSet rs) throws SQLException {
        return new Med(id(rs, 1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5), rs.getObject(6, LocalDate.class), rs.getObject(7, LocalDate.class), rs.getString(8), rs.getInt(9) == 1);
    }

    private static Appt appt(java.sql.ResultSet rs) throws SQLException {
        return new Appt(id(rs, 1), rs.getObject(2, LocalDate.class), rs.getString(3), rs.getString(4), rs.getString(5), rs.getString(6), rs.getString(7), rs.getString(8), rs.getObject(9, LocalDate.class), rs.getInt(10) == 1);
    }

    private static UUID id(java.sql.ResultSet rs, int i) throws SQLException { return Ids.fromRaw(rs.getBytes(i)); }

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
