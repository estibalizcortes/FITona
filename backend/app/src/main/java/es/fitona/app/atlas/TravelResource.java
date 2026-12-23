package es.fitona.app.atlas;

import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import es.fitona.app.security.CurrentUser;
import jakarta.inject.Inject;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.NotFoundException;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.sql.Date;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Viajes: países y ciudades visitados o deseados (404 ante lo ajeno). */
@Path("/api/v1/travel")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class TravelResource {

    public record Visit(UUID id, String country, String city, LocalDate date, String note, boolean wish) {}

    public record VisitReq(@NotNull @Pattern(regexp = "[A-Z]{2}") String country, @Size(max = 80) String city, LocalDate date,
                           @Size(max = 500) String note, boolean wish) {}

    @Inject
    Db db;

    @Inject
    CurrentUser user;

    @GET
    public List<Visit> list() {
        return all(user.id());
    }

    @POST
    public Response create(@Valid @NotNull VisitReq r) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO TRAVEL_VISITS (ID, USER_ID, COUNTRY, CITY, VISIT_DATE, NOTE, WISH) VALUES (?, ?, ?, ?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(id));
            ps.setBytes(2, Ids.toRaw(user.id()));
            ps.setString(3, r.country());
            ps.setString(4, blank(r.city()));
            ps.setDate(5, r.date() == null ? null : Date.valueOf(r.date()));
            ps.setString(6, blank(r.note()));
            ps.setInt(7, r.wish() ? 1 : 0);
        });
        return Response.status(201).entity(new Visit(id, r.country(), blank(r.city()), r.date(), blank(r.note()), r.wish())).build();
    }

    @DELETE
    @Path("/{id}")
    public Response delete(@PathParam("id") UUID id) {
        int n = db.update("DELETE FROM TRAVEL_VISITS WHERE ID = ? AND USER_ID = ?", ps -> {
            ps.setBytes(1, Ids.toRaw(id));
            ps.setBytes(2, Ids.toRaw(user.id()));
        });
        if (n == 0) throw new NotFoundException();
        return Response.noContent().build();
    }

    /** También lo usa la exportación RGPD. */
    public List<Visit> all(UUID u) {
        return db.query("SELECT ID, COUNTRY, CITY, VISIT_DATE, NOTE, WISH FROM TRAVEL_VISITS WHERE USER_ID = ? ORDER BY VISIT_DATE DESC NULLS LAST, CREATED_AT DESC",
                ps -> ps.setBytes(1, Ids.toRaw(u)), rs -> {
                    Date d = rs.getDate(4);
                    return new Visit(Ids.fromRaw(rs.getBytes(1)), rs.getString(2), rs.getString(3), d == null ? null : d.toLocalDate(), rs.getString(5), rs.getInt(6) == 1);
                });
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }
}
