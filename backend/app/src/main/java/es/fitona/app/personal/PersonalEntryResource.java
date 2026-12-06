package es.fitona.app.personal;

import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import es.fitona.app.security.CurrentUser;
import jakarta.inject.Inject;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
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
import java.math.BigDecimal;
import java.sql.Date;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Salud, Economía, Deporte y Cuidado personal: registros propios (404 ante lo ajeno). */
@Path("/api/v1/personal")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class PersonalEntryResource {

    private static final Map<String, Set<String>> KINDS = Map.of(
            "health", Set.of("MEDICATION", "APPOINTMENT", "RECORD"),
            "money", Set.of("EXPENSE", "INCOME", "BUDGET"),
            "sport", Set.of("RUN", "STRENGTH"),
            "care", Set.of("ROUTINE", "PRODUCT"));
    /** Datos de salud (RGPD art. 9): requieren aceptación expresa antes de guardar. */
    private static final Set<String> SENSITIVE = Set.of("health", "sport");
    private static final String CONSENT_VERSION = "modules-1";
    private static final String COLS = "ID, MODULE, KIND, ENTRY_DATE, TITLE, AMOUNT, MINUTES, DETAIL, DONE_ON";

    public record Entry(UUID id, String module, String kind, LocalDate date, String title, BigDecimal amount, Integer minutes,
                        String detail, LocalDate doneOn) {}

    public record EntryRequest(
            @NotNull String kind,
            @NotNull LocalDate date,
            @NotBlank @Size(max = 200) String title,
            @DecimalMin("0") @DecimalMax("9999999999") @Digits(integer = 10, fraction = 2) BigDecimal amount,
            @Min(1) @Max(6000) Integer minutes,
            @Size(max = 2000) String detail,
            LocalDate doneOn) {}

    public record Consent(boolean granted) {}

    @Inject
    Db db;

    @Inject
    CurrentUser user;

    @GET
    @Path("/consent")
    public Consent consent() {
        return new Consent(hasConsent());
    }

    @POST
    @Path("/consent")
    public Consent grant() {
        if (!hasConsent()) {
            db.update("INSERT INTO USER_CONSENTS (USER_ID, CONSENT_CODE, POLICY_VERSION, GRANTED, DECISION_SOURCE) "
                    + "VALUES (?, 'HEALTH_DATA_PROCESSING', '" + CONSENT_VERSION + "', TRUE, 'FEATURE_PROMPT')",
                    ps -> ps.setBytes(1, Ids.toRaw(user.id())));
        }
        return new Consent(true);
    }

    // shortcut: sin paginación (uso personal); paginar por mes si un módulo pasa de unos miles de registros.
    @GET
    @Path("/{module}/entries")
    public List<Entry> list(@PathParam("module") String module) {
        kinds(module);
        return db.query("SELECT " + COLS + " FROM PERSONAL_ENTRIES WHERE USER_ID = ? AND MODULE = ? ORDER BY ENTRY_DATE DESC, CREATED_AT DESC",
                ps -> {
                    ps.setBytes(1, Ids.toRaw(user.id()));
                    ps.setString(2, module);
                }, PersonalEntryResource::map);
    }

    @POST
    @Path("/{module}/entries")
    public Response create(@PathParam("module") String module, @Valid @NotNull EntryRequest r) {
        check(module, r);
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO PERSONAL_ENTRIES (KIND, ENTRY_DATE, TITLE, AMOUNT, MINUTES, DETAIL, DONE_ON, ID, USER_ID, MODULE) "
                + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", ps -> bind(ps, r, id, module));
        return Response.status(201).entity(find(module, id)).build();
    }

    @PUT
    @Path("/{module}/entries/{id}")
    public Entry update(@PathParam("module") String module, @PathParam("id") UUID id, @Valid @NotNull EntryRequest r) {
        check(module, r);
        int n = db.update("UPDATE PERSONAL_ENTRIES SET KIND = ?, ENTRY_DATE = ?, TITLE = ?, AMOUNT = ?, MINUTES = ?, DETAIL = ?, DONE_ON = ? "
                + "WHERE ID = ? AND USER_ID = ? AND MODULE = ?", ps -> bind(ps, r, id, module));
        if (n == 0) throw new NotFoundException();
        return find(module, id);
    }

    @DELETE
    @Path("/{module}/entries/{id}")
    public Response delete(@PathParam("module") String module, @PathParam("id") UUID id) {
        int n = db.update("DELETE FROM PERSONAL_ENTRIES WHERE ID = ? AND USER_ID = ? AND MODULE = ?", ps -> {
            ps.setBytes(1, Ids.toRaw(id));
            ps.setBytes(2, Ids.toRaw(user.id()));
            ps.setString(3, module);
        });
        if (n == 0) throw new NotFoundException();
        return Response.noContent().build();
    }

    /** Exportación RGPD: todo lo de la persona. */
    public List<Entry> all(UUID u) {
        return db.query("SELECT " + COLS + " FROM PERSONAL_ENTRIES WHERE USER_ID = ? ORDER BY MODULE, ENTRY_DATE, CREATED_AT",
                ps -> ps.setBytes(1, Ids.toRaw(u)), PersonalEntryResource::map);
    }

    private boolean hasConsent() {
        return db.queryOne("SELECT ID FROM USER_CONSENTS WHERE USER_ID = ? AND CONSENT_CODE = 'HEALTH_DATA_PROCESSING' AND POLICY_VERSION = '"
                + CONSENT_VERSION + "' FETCH FIRST 1 ROWS ONLY", ps -> ps.setBytes(1, Ids.toRaw(user.id())), rs -> rs.getLong(1)) != null;
    }

    private static Set<String> kinds(String module) {
        Set<String> k = KINDS.get(module);
        if (k == null) throw new NotFoundException();
        return k;
    }

    private void check(String module, EntryRequest r) {
        if (!kinds(module).contains(r.kind())) throw new IllegalArgumentException("Tipo no válido.");
        if (module.equals("money") && r.amount() == null) throw new IllegalArgumentException("Falta el importe.");
        if (SENSITIVE.contains(module) && !hasConsent()) throw new IllegalArgumentException("Falta tu consentimiento para guardar datos de salud.");
    }

    private Entry find(String module, UUID id) {
        return db.queryOne("SELECT " + COLS + " FROM PERSONAL_ENTRIES WHERE ID = ? AND USER_ID = ? AND MODULE = ?", ps -> {
            ps.setBytes(1, Ids.toRaw(id));
            ps.setBytes(2, Ids.toRaw(user.id()));
            ps.setString(3, module);
        }, PersonalEntryResource::map);
    }

    private void bind(PreparedStatement ps, EntryRequest r, UUID id, String module) throws SQLException {
        ps.setString(1, r.kind());
        ps.setDate(2, Date.valueOf(r.date()));
        ps.setString(3, r.title().trim());
        ps.setBigDecimal(4, r.amount());
        if (r.minutes() == null) ps.setNull(5, Types.INTEGER); else ps.setInt(5, r.minutes());
        ps.setString(6, r.detail() == null || r.detail().isBlank() ? null : r.detail().trim());
        if (r.doneOn() == null) ps.setNull(7, Types.DATE); else ps.setDate(7, Date.valueOf(r.doneOn()));
        ps.setBytes(8, Ids.toRaw(id));
        ps.setBytes(9, Ids.toRaw(user.id()));
        ps.setString(10, module);
    }

    private static Entry map(ResultSet rs) throws SQLException {
        int min = rs.getInt(7);
        Integer minutes = rs.wasNull() ? null : min;
        Date done = rs.getDate(9);
        return new Entry(Ids.fromRaw(rs.getBytes(1)), rs.getString(2), rs.getString(3), rs.getDate(4).toLocalDate(), rs.getString(5),
                rs.getBigDecimal(6), minutes, rs.getString(8), done == null ? null : done.toLocalDate());
    }
}
