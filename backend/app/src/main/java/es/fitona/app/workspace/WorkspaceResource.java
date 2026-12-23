package es.fitona.app.workspace;

import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import es.fitona.app.security.CurrentUser;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import jakarta.validation.Valid;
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
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;

/**
 * Trabajo: proyectos, tareas (estados, prioridad, subtareas, recurrencia), reuniones con acuerdos y decisiones, e informe semanal
 * hecho con los registros reales. Nada sale a servicios externos: el resumen es un texto que la persona puede copiar.
 */
@Path("/api/v1/workspace")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class WorkspaceResource {

    public record Project(UUID id, String name, String description, boolean archived, int openTasks, int doneTasks, String summary) {}

    public record ProjectReq(@NotBlank @Size(max = 80) String name, @Size(max = 500) String description, Boolean archived, @Size(max = 20000) String summary) {}

    public record Task(UUID id, UUID projectId, String projectName, UUID parentId, UUID meetingId, String title, String description, String status, String priority,
                       LocalDate dueDate, String blockReason, String recurrence, LocalDate completedOn) {}

    public record TaskReq(@NotBlank @Size(max = 200) String title, UUID projectId, UUID parentId, @Size(max = 1000) String description,
                          @Pattern(regexp = "TODO|DOING|BLOCK|DONE") String status, @Pattern(regexp = "LOW|NORMAL|HIGH") String priority, LocalDate dueDate,
                          @Size(max = 300) String blockReason, @Pattern(regexp = "NONE|DAILY|WEEKLY|MONTHLY") String recurrence) {}

    public record Meeting(UUID id, UUID projectId, String projectName, LocalDate date, String time, String title, String participants, String notes, String agreements, String decisions, String summary) {}

    public record MeetingReq(@NotNull LocalDate date, @Pattern(regexp = "^$|([01]\\d|2[0-3]):[0-5]\\d") String time, @NotBlank @Size(max = 160) String title, UUID projectId,
                             @Size(max = 300) String participants, @Size(max = 2000) String notes, @Size(max = 2000) String agreements, @Size(max = 2000) String decisions, @Size(max = 20000) String summary) {}

    public record AgreementReq(@NotBlank @Size(max = 200) String text, LocalDate dueDate) {}

    public record Report(String text) {}

    private static final String TASK_SQL = "SELECT t.ID, t.PROJECT_ID, p.NAME, t.PARENT_ID, t.MEETING_ID, t.TITLE, t.DESCRIPTION, t.STATUS, t.PRIORITY, t.DUE_DATE, t.BLOCK_REASON, t.RECURRENCE, t.COMPLETED_ON "
            + "FROM WORK_TASKS t LEFT JOIN WORK_PROJECTS p ON p.ID = t.PROJECT_ID WHERE t.USER_ID = ?";
    private static final String MEET_SQL = "SELECT m.ID, m.PROJECT_ID, p.NAME, m.MEET_DATE, m.MEET_TIME, m.TITLE, m.PARTICIPANTS, m.NOTES, m.AGREEMENTS, m.DECISIONS, m.SUMMARY "
            + "FROM WORK_MEETINGS m LEFT JOIN WORK_PROJECTS p ON p.ID = m.PROJECT_ID WHERE m.USER_ID = ?";

    @Inject
    Db db;

    @Inject
    CurrentUser user;

    // ---------------- proyectos ----------------

    @GET
    @Path("/projects")
    public List<Project> projects(@QueryParam("state") String state) {
        return db.query("SELECT p.ID, p.NAME, p.DESCRIPTION, p.ARCHIVED, (SELECT COUNT(*) FROM WORK_TASKS t WHERE t.PROJECT_ID = p.ID AND t.STATUS <> 'DONE'), "
                + "(SELECT COUNT(*) FROM WORK_TASKS t WHERE t.PROJECT_ID = p.ID AND t.STATUS = 'DONE'), p.SUMMARY FROM WORK_PROJECTS p WHERE p.USER_ID = ?" + ("all".equals(state) ? "" : " AND p.ARCHIVED = 0")
                + " ORDER BY p.ARCHIVED, p.NAME", b(user.id()), rs -> new Project(id(rs, 1), rs.getString(2), rs.getString(3), rs.getInt(4) == 1, rs.getInt(5), rs.getInt(6), rs.getString(7)));
    }

    @POST
    @Path("/projects")
    public Response addProject(@Valid ProjectReq r) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO WORK_PROJECTS (ID, USER_ID, NAME, DESCRIPTION, SUMMARY) VALUES (?, ?, ?, ?, ?)", ps -> { ps.setBytes(1, Ids.toRaw(id)); ps.setBytes(2, Ids.toRaw(user.id())); ps.setString(3, r.name().strip()); ps.setString(4, r.description()); ps.setString(5, blank(r.summary())); });
        return Response.status(201).entity(projects("all").stream().filter(p -> p.id().equals(id)).findFirst().orElseThrow()).build();
    }

    @PUT
    @Path("/projects/{id}")
    public Project updateProject(@PathParam("id") UUID id, @Valid ProjectReq r) {
        int n = db.update("UPDATE WORK_PROJECTS SET NAME = ?, DESCRIPTION = ?, ARCHIVED = ?, SUMMARY = ? WHERE ID = ? AND USER_ID = ?", ps -> {
            ps.setString(1, r.name().strip()); ps.setString(2, r.description()); ps.setInt(3, Boolean.TRUE.equals(r.archived()) ? 1 : 0); ps.setString(4, blank(r.summary())); ps.setBytes(5, Ids.toRaw(id)); ps.setBytes(6, Ids.toRaw(user.id()));
        });
        if (n == 0) throw new NotFoundException();
        return projects("all").stream().filter(p -> p.id().equals(id)).findFirst().orElseThrow();
    }

    // ---------------- tareas ----------------

    /** {@code scope}: today (vencen hoy o antes, abiertas) · open · done · all; con proyecto y texto opcionales. */
    @GET
    @Path("/tasks")
    public List<Task> tasks(@QueryParam("scope") String scope, @QueryParam("project") UUID project, @QueryParam("q") String q, @QueryParam("status") String status) {
        StringBuilder sql = new StringBuilder(TASK_SQL);
        List<Object> a = new ArrayList<>(List.of(user.id()));
        if ("today".equals(scope)) { sql.append(" AND t.STATUS <> 'DONE' AND t.DUE_DATE <= ?"); a.add(LocalDate.now()); }
        else if ("done".equals(scope)) sql.append(" AND t.STATUS = 'DONE'");
        else if (!"all".equals(scope)) sql.append(" AND t.STATUS <> 'DONE'");
        if (project != null) { sql.append(" AND t.PROJECT_ID = ?"); a.add(project); }
        if (status != null && status.matches("TODO|DOING|BLOCK|DONE")) { sql.append(" AND t.STATUS = ?"); a.add(status); }
        if (q != null && !q.isBlank()) { sql.append(" AND LOWER(t.TITLE) LIKE ?"); a.add("%" + q.strip().toLowerCase().replace("%", "") + "%"); }
        sql.append(" ORDER BY CASE t.PRIORITY WHEN 'HIGH' THEN 1 WHEN 'NORMAL' THEN 2 ELSE 3 END, t.DUE_DATE, t.CREATED_AT");
        return db.query(sql.toString(), b(a.toArray()), WorkspaceResource::task);
    }

    @POST
    @Path("/tasks")
    @Transactional
    public Response addTask(@Valid TaskReq r) {
        UUID id = UUID.randomUUID();
        insertTask(id, r, null);
        return Response.status(201).entity(oneTask(id)).build();
    }

    @PUT
    @Path("/tasks/{id}")
    @Transactional
    public Task updateTask(@PathParam("id") UUID id, @Valid TaskReq r) {
        Task before = oneTask(id);
        owns("WORK_PROJECTS", r.projectId());
        String status = r.status() == null ? "TODO" : r.status();
        if ("BLOCK".equals(status) && (r.blockReason() == null || r.blockReason().isBlank())) throw new IllegalArgumentException("Indica qué bloquea la tarea.");
        int n = db.update("UPDATE WORK_TASKS SET TITLE = ?, DESCRIPTION = ?, PROJECT_ID = ?, STATUS = ?, PRIORITY = ?, DUE_DATE = ?, BLOCK_REASON = ?, RECURRENCE = ?, COMPLETED_ON = ? WHERE ID = ? AND USER_ID = ?", ps -> {
            ps.setString(1, r.title().strip()); ps.setString(2, r.description()); ps.setBytes(3, r.projectId() == null ? null : Ids.toRaw(r.projectId())); ps.setString(4, status);
            ps.setString(5, r.priority() == null ? "NORMAL" : r.priority()); ps.setObject(6, r.dueDate()); ps.setString(7, "BLOCK".equals(status) ? r.blockReason() : null);
            ps.setString(8, r.recurrence() == null ? "NONE" : r.recurrence()); ps.setObject(9, "DONE".equals(status) ? (before.completedOn() != null ? before.completedOn() : LocalDate.now()) : null);
            ps.setBytes(10, Ids.toRaw(id)); ps.setBytes(11, Ids.toRaw(user.id()));
        });
        if (n == 0) throw new NotFoundException();
        if ("DONE".equals(status) && !"DONE".equals(before.status())) nextOccurrence(before, r);
        return oneTask(id);
    }

    @DELETE
    @Path("/tasks/{id}")
    public Response deleteTask(@PathParam("id") UUID id) { return del("WORK_TASKS", id); }

    /** Al completar una tarea recurrente se crea la siguiente (fecha límite + periodo). La completada se conserva en el historial. */
    private void nextOccurrence(Task t, TaskReq r) {
        String rec = r.recurrence() == null ? "NONE" : r.recurrence();
        if ("NONE".equals(rec)) return;
        LocalDate base = r.dueDate() != null ? r.dueDate() : LocalDate.now();
        LocalDate next = "DAILY".equals(rec) ? base.plusDays(1) : "WEEKLY".equals(rec) ? base.plusWeeks(1) : base.plusMonths(1);
        // Si se reabre y se vuelve a completar, la siguiente ya existe: no se duplica.
        Integer same = db.queryOne("SELECT COUNT(*) FROM WORK_TASKS WHERE USER_ID = ? AND TITLE = ? AND RECURRENCE = ? AND DUE_DATE = ?", b(user.id(), r.title().strip(), rec, next), rs -> rs.getInt(1));
        if (same != null && same > 0) return;
        insertTask(UUID.randomUUID(), new TaskReq(r.title(), r.projectId(), t.parentId(), r.description(), "TODO", r.priority(), next, null, rec), null);
    }

    // ---------------- reuniones ----------------

    @GET
    @Path("/meetings")
    public List<Meeting> meetings(@QueryParam("from") String from, @QueryParam("to") String to, @QueryParam("project") UUID project) {
        LocalDate t = date(to, LocalDate.now().plusDays(60));
        LocalDate f = date(from, t.minusDays(180));
        StringBuilder sql = new StringBuilder(MEET_SQL + " AND m.MEET_DATE BETWEEN ? AND ?");
        List<Object> a = new ArrayList<>(List.of(user.id(), f, t));
        if (project != null) { sql.append(" AND m.PROJECT_ID = ?"); a.add(project); }
        return db.query(sql + " ORDER BY m.MEET_DATE DESC, m.MEET_TIME DESC", b(a.toArray()), WorkspaceResource::meeting);
    }

    @POST
    @Path("/meetings")
    public Response addMeeting(@Valid MeetingReq r) {
        UUID id = UUID.randomUUID();
        owns("WORK_PROJECTS", r.projectId());
        db.update("INSERT INTO WORK_MEETINGS (ID, USER_ID, PROJECT_ID, MEET_DATE, MEET_TIME, TITLE, PARTICIPANTS, NOTES, AGREEMENTS, DECISIONS, SUMMARY) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(id)); ps.setBytes(2, Ids.toRaw(user.id())); bindMeeting(ps, 3, r);
        });
        return Response.status(201).entity(oneMeeting(id)).build();
    }

    @PUT
    @Path("/meetings/{id}")
    public Meeting updateMeeting(@PathParam("id") UUID id, @Valid MeetingReq r) {
        owns("WORK_PROJECTS", r.projectId());
        int n = db.update("UPDATE WORK_MEETINGS SET PROJECT_ID = ?, MEET_DATE = ?, MEET_TIME = ?, TITLE = ?, PARTICIPANTS = ?, NOTES = ?, AGREEMENTS = ?, DECISIONS = ?, SUMMARY = ? WHERE ID = ? AND USER_ID = ?", ps -> {
            bindMeeting(ps, 1, r); ps.setBytes(10, Ids.toRaw(id)); ps.setBytes(11, Ids.toRaw(user.id()));
        });
        if (n == 0) throw new NotFoundException();
        return oneMeeting(id);
    }

    @DELETE
    @Path("/meetings/{id}")
    public Response deleteMeeting(@PathParam("id") UUID id) { return del("WORK_MEETINGS", id); }

    /** Convierte un acuerdo en tarea sin copiarlo a mano; queda enlazada a la reunión. */
    @POST
    @Path("/meetings/{id}/task")
    @Transactional
    public Response agreementToTask(@PathParam("id") UUID id, @Valid AgreementReq r) {
        Meeting m = oneMeeting(id);
        UUID t = UUID.randomUUID();
        insertTask(t, new TaskReq(r.text().strip(), m.projectId(), null, "Acuerdo de la reunión «" + m.title() + "» (" + m.date() + ")", "TODO", "NORMAL", r.dueDate(), null, "NONE"), id);
        return Response.status(201).entity(oneTask(t)).build();
    }

    // ---------------- informe ----------------

    /** De todos los proyectos o de uno: con uno, entra su resumen y se omiten las notas del cuaderno, que no pertenecen a ningún proyecto. */
    @GET
    @Path("/report")
    public Report report(@QueryParam("from") String from, @QueryParam("to") String to, @QueryParam("project") UUID project) {
        LocalDate t = date(to, LocalDate.now());
        LocalDate f = date(from, t.minusDays(6));
        if (f.isAfter(t) || f.plusDays(366).isBefore(t)) throw new IllegalArgumentException("El intervalo debe ir de 1 a 366 días.");
        owns("WORK_PROJECTS", project);
        List<Project> ps = projects("all").stream().filter(p -> project == null || p.id().equals(project)).toList();
        StringBuilder sb = new StringBuilder(project == null ? "Resumen de trabajo" : "Resumen de «" + ps.get(0).name() + "»").append(" del " + f + " al " + t + "\n(Hecho solo con lo que he registrado en FITona.)\n");
        List<Task> done = db.query(TASK_SQL + " AND t.STATUS = 'DONE' AND t.COMPLETED_ON BETWEEN ? AND ? ORDER BY t.COMPLETED_ON", b(user.id(), f, t), WorkspaceResource::task);
        List<Task> open = tasks("open", null, null, null);
        List<Meeting> ms = meetings(f.toString(), t.toString(), null);
        for (Project p : ps) {
            if (project != null || Stream.of(done, open).flatMap(List::stream).anyMatch(x -> p.id().equals(x.projectId())) || ms.stream().anyMatch(m -> p.id().equals(m.projectId()))) section(sb, p.name(), p.summary(), p.id(), done, open, ms);
        }
        if (project == null) {
            section(sb, "Sin proyecto", null, null, done, open, ms);
            sb.append("\nNOTAS DEL CUADERNO\n");
            lines(sb, db.query("SELECT ENTRY_DATE, TITLE FROM WORK_ENTRIES WHERE USER_ID = ? AND ENTRY_DATE BETWEEN ? AND ? ORDER BY ENTRY_DATE", b(user.id(), f, t),
                    rs -> rs.getObject(1, LocalDate.class) + " " + (rs.getString(2) == null ? "(nota sin título)" : rs.getString(2))), "Sin notas.");
        }
        return new Report(sb.toString());
    }

    private static void section(StringBuilder sb, String name, String summary, UUID project, List<Task> done, List<Task> open, List<Meeting> meetings) {
        List<Task> d = done.stream().filter(x -> java.util.Objects.equals(project, x.projectId())).toList(), o = open.stream().filter(x -> java.util.Objects.equals(project, x.projectId())).toList();
        List<Meeting> ms = meetings.stream().filter(m -> java.util.Objects.equals(project, m.projectId())).toList();
        if (project == null && d.isEmpty() && o.isEmpty() && ms.isEmpty()) return;
        sb.append("\n").append(name.toUpperCase(java.util.Locale.ROOT)).append("\n");
        if (summary != null) sb.append(summary).append("\n");
        sb.append("Terminado:\n");
        lines(sb, d.stream().map(x -> x.title() + " (" + x.completedOn() + ")").toList(), "Nada marcado como terminado.");
        sb.append("Pendiente:\n");
        lines(sb, o.stream().map(x -> x.title() + (x.dueDate() == null ? "" : ", para el " + x.dueDate()) + ("BLOCK".equals(x.status()) ? ". Bloqueada: " + x.blockReason() : "")).toList(), "Sin tareas pendientes.");
        if (ms.isEmpty()) return;
        sb.append("Reuniones:\n");
        for (Meeting m : ms) {
            sb.append("- ").append(m.date()).append(" ").append(m.title()).append("\n");
            if (m.summary() != null) sb.append("   ").append(m.summary().replace("\n", "\n   ")).append("\n");
            if (blank(m.agreements()) != null) sb.append("   Acuerdos: ").append(m.agreements().strip().replace("\n", "; ")).append("\n");
            if (blank(m.decisions()) != null) sb.append("   Decisiones: ").append(m.decisions().strip().replace("\n", "; ")).append("\n");
        }
    }

    // ---------------- utilidades ----------------

    private static void lines(StringBuilder sb, List<String> items, String empty) {
        if (items.isEmpty()) sb.append("- ").append(empty).append("\n");
        for (String s : items) sb.append("- ").append(s).append("\n");
    }

    private void insertTask(UUID id, TaskReq r, UUID meeting) {
        owns("WORK_PROJECTS", r.projectId());
        if (r.parentId() != null) oneTask(r.parentId());
        String status = r.status() == null ? "TODO" : r.status();
        if ("BLOCK".equals(status) && (r.blockReason() == null || r.blockReason().isBlank())) throw new IllegalArgumentException("Indica qué bloquea la tarea.");
        db.update("INSERT INTO WORK_TASKS (ID, USER_ID, PROJECT_ID, PARENT_ID, MEETING_ID, TITLE, DESCRIPTION, STATUS, PRIORITY, DUE_DATE, BLOCK_REASON, RECURRENCE, COMPLETED_ON) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(id)); ps.setBytes(2, Ids.toRaw(user.id())); ps.setBytes(3, r.projectId() == null ? null : Ids.toRaw(r.projectId()));
            ps.setBytes(4, r.parentId() == null ? null : Ids.toRaw(r.parentId())); ps.setBytes(5, meeting == null ? null : Ids.toRaw(meeting));
            ps.setString(6, r.title().strip()); ps.setString(7, r.description()); ps.setString(8, status); ps.setString(9, r.priority() == null ? "NORMAL" : r.priority());
            ps.setObject(10, r.dueDate()); ps.setString(11, "BLOCK".equals(status) ? r.blockReason() : null); ps.setString(12, r.recurrence() == null ? "NONE" : r.recurrence());
            ps.setObject(13, "DONE".equals(status) ? LocalDate.now() : null);
        });
    }

    private Task oneTask(UUID id) {
        Task t = db.queryOne(TASK_SQL + " AND t.ID = ?", b(user.id(), id), WorkspaceResource::task);
        if (t == null) throw new NotFoundException();
        return t;
    }

    private Meeting oneMeeting(UUID id) {
        Meeting m = db.queryOne(MEET_SQL + " AND m.ID = ?", b(user.id(), id), WorkspaceResource::meeting);
        if (m == null) throw new NotFoundException();
        return m;
    }

    private void owns(String table, UUID id) {
        if (id == null) return;
        Integer n = db.queryOne("SELECT COUNT(*) FROM " + table + " WHERE ID = ? AND USER_ID = ?", b(id, user.id()), rs -> rs.getInt(1));
        if (n == null || n == 0) throw new NotFoundException();
    }

    private Response del(String table, UUID id) {
        int n = db.update("DELETE FROM " + table + " WHERE ID = ? AND USER_ID = ?", b(id, user.id()));
        if (n == 0) throw new NotFoundException();
        return Response.noContent().build();
    }

    private static void bindMeeting(java.sql.PreparedStatement ps, int k, MeetingReq r) throws SQLException {
        ps.setBytes(k++, r.projectId() == null ? null : Ids.toRaw(r.projectId())); ps.setObject(k++, r.date()); ps.setString(k++, r.time() == null || r.time().isBlank() ? null : r.time());
        ps.setString(k++, r.title().strip()); ps.setString(k++, r.participants()); ps.setString(k++, r.notes()); ps.setString(k++, r.agreements()); ps.setString(k++, r.decisions()); ps.setString(k, blank(r.summary()));
    }

    private static Task task(java.sql.ResultSet rs) throws SQLException {
        return new Task(id(rs, 1), rs.getBytes(2) == null ? null : id(rs, 2), rs.getString(3), rs.getBytes(4) == null ? null : id(rs, 4), rs.getBytes(5) == null ? null : id(rs, 5), rs.getString(6),
                rs.getString(7), rs.getString(8), rs.getString(9), rs.getObject(10, LocalDate.class), rs.getString(11), rs.getString(12), rs.getObject(13, LocalDate.class));
    }

    private static Meeting meeting(java.sql.ResultSet rs) throws SQLException {
        return new Meeting(id(rs, 1), rs.getBytes(2) == null ? null : id(rs, 2), rs.getString(3), rs.getObject(4, LocalDate.class), rs.getString(5), rs.getString(6), rs.getString(7), rs.getString(8), rs.getString(9), rs.getString(10), rs.getString(11));
    }

    private static String blank(String s) { return s == null || s.isBlank() ? null : s.strip(); }

    private static UUID id(java.sql.ResultSet rs, int i) throws SQLException { return Ids.fromRaw(rs.getBytes(i)); }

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
