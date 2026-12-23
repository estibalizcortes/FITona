package es.fitona.app.atlas;

import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import es.fitona.app.security.CurrentUser;
import jakarta.inject.Inject;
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
import java.sql.Date;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Hábitos semanales de la agenda y los días en que se marcaron (404 ante lo ajeno). Sin rachas: solo lo hecho. */
@Path("/api/v1/habits")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class HabitResource {

    public record Habit(UUID id, String title, String module, String days, String priority, List<LocalDate> done) {}

    public record HabitReq(@NotBlank @Size(max = 120) String title,
                           @NotNull @Pattern(regexp = "food|work|health|money|sport|care|travel") String module,
                           @NotNull @Pattern(regexp = "(?=.*1)[01]{7}") String days,
                           @NotNull @Pattern(regexp = "LOW|NORMAL|HIGH") String priority) {}

    public record Mark(@NotNull LocalDate date, boolean done) {}

    @Inject
    Db db;

    @Inject
    CurrentUser user;

    @GET
    public List<Habit> list(@QueryParam("from") String from, @QueryParam("to") String to) {
        LocalDate f = date(from, LocalDate.now().minusDays(6));
        LocalDate t = date(to, f.plusDays(6));
        return all(user.id(), f, t);
    }

    /** También lo usa la exportación RGPD. */
    public List<Habit> all(UUID u, LocalDate from, LocalDate to) {
        // Dos consultas y no una por hábito: anidarlas ocuparía varias conexiones a la vez.
        Map<UUID, List<LocalDate>> done = new HashMap<>();
        db.query("SELECT HABIT_ID, LOG_DATE FROM HABIT_LOGS WHERE USER_ID = ? AND LOG_DATE BETWEEN ? AND ? ORDER BY LOG_DATE", ps -> {
            ps.setBytes(1, Ids.toRaw(u));
            ps.setDate(2, Date.valueOf(from));
            ps.setDate(3, Date.valueOf(to));
        }, rs -> done.computeIfAbsent(Ids.fromRaw(rs.getBytes(1)), k -> new ArrayList<>()).add(rs.getDate(2).toLocalDate()));
        return db.query("SELECT ID, TITLE, MODULE, DAYS, PRIORITY FROM HABITS WHERE USER_ID = ? ORDER BY CREATED_AT",
                ps -> ps.setBytes(1, Ids.toRaw(u)), rs -> {
                    UUID id = Ids.fromRaw(rs.getBytes(1));
                    return new Habit(id, rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5), done.getOrDefault(id, List.of()));
                });
    }

    @POST
    public Response create(@Valid @NotNull HabitReq r) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO HABITS (ID, USER_ID, TITLE, MODULE, DAYS, PRIORITY) VALUES (?, ?, ?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(id));
            ps.setBytes(2, Ids.toRaw(user.id()));
            ps.setString(3, r.title().strip());
            ps.setString(4, r.module());
            ps.setString(5, r.days());
            ps.setString(6, r.priority());
        });
        return Response.status(201).entity(new Habit(id, r.title().strip(), r.module(), r.days(), r.priority(), List.of())).build();
    }

    @PUT
    @Path("/{id}/log")
    public Response mark(@PathParam("id") UUID id, @Valid @NotNull Mark m) {
        owned(id);
        // Borrar y volver a insertar: marcar dos veces no duplica.
        db.update("DELETE FROM HABIT_LOGS WHERE HABIT_ID = ? AND LOG_DATE = ?", ps -> {
            ps.setBytes(1, Ids.toRaw(id));
            ps.setDate(2, Date.valueOf(m.date()));
        });
        if (m.done()) {
            db.update("INSERT INTO HABIT_LOGS (HABIT_ID, USER_ID, LOG_DATE) VALUES (?, ?, ?)", ps -> {
                ps.setBytes(1, Ids.toRaw(id));
                ps.setBytes(2, Ids.toRaw(user.id()));
                ps.setDate(3, Date.valueOf(m.date()));
            });
        }
        return Response.noContent().build();
    }

    @DELETE
    @Path("/{id}")
    public Response delete(@PathParam("id") UUID id) {
        owned(id);
        db.update("DELETE FROM HABITS WHERE ID = ? AND USER_ID = ?", ps -> {
            ps.setBytes(1, Ids.toRaw(id));
            ps.setBytes(2, Ids.toRaw(user.id()));
        });
        return Response.noContent().build();
    }

    private void owned(UUID id) {
        Integer n = db.queryOne("SELECT COUNT(*) FROM HABITS WHERE ID = ? AND USER_ID = ?", ps -> {
            ps.setBytes(1, Ids.toRaw(id));
            ps.setBytes(2, Ids.toRaw(user.id()));
        }, rs -> rs.getInt(1));
        if (n == null || n == 0) throw new NotFoundException();
    }

    private static LocalDate date(String s, LocalDate def) {
        try {
            return s == null || s.isBlank() ? def : LocalDate.parse(s);
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("Fecha no válida (use AAAA-MM-DD).");
        }
    }
}
