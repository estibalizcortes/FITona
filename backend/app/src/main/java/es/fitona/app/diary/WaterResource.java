package es.fitona.app.diary;

import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import es.fitona.app.security.CurrentUser;
import jakarta.inject.Inject;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.NotFoundException;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.UUID;

/** Registro de agua opcional: tomas en ml que se pueden deshacer. Sin objetivo médico: la meta es una preferencia de la persona. */
@Path("/api/v1/water")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class WaterResource {

    public record Intake(UUID id, int ml) {}

    public record Day(LocalDate date, int totalMl, List<Intake> intakes) {}

    public record Add(@NotNull LocalDate date, @Min(1) @Max(5000) int ml) {}

    @Inject
    Db db;

    @Inject
    CurrentUser user;

    @GET
    public Day day(@QueryParam("date") String date) {
        LocalDate d;
        try {
            d = date == null || date.isBlank() ? LocalDate.now() : LocalDate.parse(date);
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("Fecha no válida (use AAAA-MM-DD).");
        }
        List<Intake> list = db.query("SELECT ID, ML FROM WATER_LOGS WHERE USER_ID = ? AND LOG_DATE = ? ORDER BY CREATED_AT, ID", ps -> {
            ps.setBytes(1, Ids.toRaw(user.id()));
            ps.setObject(2, d);
        }, rs -> new Intake(Ids.fromRaw(rs.getBytes(1)), rs.getInt(2)));
        return new Day(d, list.stream().mapToInt(Intake::ml).sum(), list);
    }

    @POST
    public Day add(@Valid Add req) {
        LocalDate today = LocalDate.now();
        if (req.date().isBefore(today.minusYears(2)) || req.date().isAfter(today.plusDays(1))) {
            throw new IllegalArgumentException("La fecha está fuera del rango admitido.");
        }
        db.update("INSERT INTO WATER_LOGS (USER_ID, LOG_DATE, ML) VALUES (?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(user.id()));
            ps.setObject(2, req.date());
            ps.setInt(3, req.ml());
        });
        return day(req.date().toString());
    }

    @DELETE
    @Path("/{id}")
    public Response undo(@PathParam("id") UUID id) {
        int n = db.update("DELETE FROM WATER_LOGS WHERE ID = ? AND USER_ID = ?", ps -> {
            ps.setBytes(1, Ids.toRaw(id));
            ps.setBytes(2, Ids.toRaw(user.id()));
        });
        if (n == 0) throw new NotFoundException();
        return Response.noContent().build();
    }
}
