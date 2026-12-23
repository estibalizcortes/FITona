package es.fitona.app.atlas;

import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import es.fitona.app.security.CurrentUser;
import jakarta.inject.Inject;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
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

    public record Visit(UUID id, String country, String city, LocalDate date, LocalDate endDate, String note, boolean wish, String place) {}

    public record VisitReq(@NotNull @Pattern(regexp = "[A-Z]{2}") String country, @Size(max = 80) String city, LocalDate date, LocalDate endDate,
                           @Size(max = 2000) String note, boolean wish, @Pattern(regexp = "[0-9]{2}([0-9]{3})?") String place) {

        @AssertTrue(message = "La vuelta no puede ser anterior a la ida")
        public boolean isDatesInOrder() {
            return endDate == null || date != null && !endDate.isBefore(date);
        }

        @AssertTrue(message = "La provincia y el municipio son solo para España")
        public boolean isPlaceInSpain() {
            return place == null || "ES".equals(country);
        }
    }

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
        write("INSERT INTO TRAVEL_VISITS (COUNTRY, CITY, VISIT_DATE, END_DATE, NOTE, WISH, PLACE, ID, USER_ID) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", id, r);
        return Response.status(201).entity(view(id, r)).build();
    }

    @PUT
    @Path("/{id}")
    public Visit update(@PathParam("id") UUID id, @Valid @NotNull VisitReq r) {
        if (write("UPDATE TRAVEL_VISITS SET COUNTRY = ?, CITY = ?, VISIT_DATE = ?, END_DATE = ?, NOTE = ?, WISH = ?, PLACE = ? WHERE ID = ? AND USER_ID = ?", id, r) == 0) throw new NotFoundException();
        return view(id, r);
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
        return db.query("SELECT ID, COUNTRY, CITY, VISIT_DATE, END_DATE, NOTE, WISH, PLACE FROM TRAVEL_VISITS WHERE USER_ID = ? ORDER BY VISIT_DATE DESC NULLS LAST, CREATED_AT DESC",
                ps -> ps.setBytes(1, Ids.toRaw(u)), rs -> {
                    Date from = rs.getDate(4), to = rs.getDate(5);
                    return new Visit(Ids.fromRaw(rs.getBytes(1)), rs.getString(2), rs.getString(3), from == null ? null : from.toLocalDate(), to == null ? null : to.toLocalDate(),
                            rs.getString(6), rs.getInt(7) == 1, rs.getString(8));
                });
    }

    /** Mismo orden de parámetros al crear y al modificar. */
    private int write(String sql, UUID id, VisitReq r) {
        return db.update(sql, ps -> {
            ps.setString(1, r.country());
            ps.setString(2, blank(r.city()));
            ps.setDate(3, r.date() == null ? null : Date.valueOf(r.date()));
            ps.setDate(4, r.endDate() == null ? null : Date.valueOf(r.endDate()));
            ps.setString(5, blank(r.note()));
            ps.setInt(6, r.wish() ? 1 : 0);
            ps.setString(7, r.place());
            ps.setBytes(8, Ids.toRaw(id));
            ps.setBytes(9, Ids.toRaw(user.id()));
        });
    }

    private static Visit view(UUID id, VisitReq r) {
        return new Visit(id, r.country(), blank(r.city()), r.date(), r.endDate(), blank(r.note()), r.wish(), r.place());
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }
}
