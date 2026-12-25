package es.fitona.app.wishes;

import es.fitona.app.api.ProblemMapper;
import es.fitona.app.infra.ConflictException;
import es.fitona.app.infra.Db;
import es.fitona.app.infra.HourlyLimit;
import es.fitona.app.infra.Ids;
import es.fitona.app.security.CurrentUser;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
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
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Deseos: productos, su historial de precios y los avisos de la persona (404 ante lo ajeno). */
@Path("/api/v1/wishes")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class WishResource {

    private static final int MAX_WISHES = 30;
    private static final int MAX_DEVICES = 10;
    private static final HourlyLimit CALLS = new HourlyLimit(30);

    public record Price(LocalDate date, BigDecimal price) {}

    /** {@code status}: null si aún no se ha leído la tienda. */
    public record Wish(UUID id, String title, String url, String variant, BigDecimal target, Boolean inStock, String status, Instant checkedAt, List<Price> prices) {}

    public record WishReq(@NotBlank @Size(max = 160) String title, @Size(max = 2000) String url, @Size(max = 40) String variant,
                          @NotNull @DecimalMin("0.01") @Digits(integer = 8, fraction = 2) BigDecimal target,
                          @DecimalMin("0.01") @Digits(integer = 8, fraction = 2) BigDecimal price) {}

    public record PriceReq(@NotNull @DecimalMin("0.01") @Digits(integer = 8, fraction = 2) BigDecimal price) {}

    public record ReadReq(@NotBlank @Size(max = 2000) String url, @Size(max = 40) String variant) {}

    /** Propuesta para el formulario: no guarda nada. */
    public record Proposal(String status, String title, BigDecimal price, Boolean inStock, List<String> variants) {}

    public record Push(String publicKey) {}

    public record Device(@NotBlank @Size(max = 1000) String endpoint, @NotBlank @Size(max = 100) String p256dh, @NotBlank @Size(max = 40) String auth) {}

    public record DeviceRef(@NotBlank @Size(max = 1000) String endpoint) {}

    @Inject
    Db db;

    @Inject
    CurrentUser user;

    @Inject
    WishService service;

    @Inject
    ShopClient shop;

    @Inject
    PushClient push;

    @GET
    public List<Wish> list() {
        byte[] u = Ids.toRaw(user.id());
        Map<UUID, List<Price>> prices = new HashMap<>();
        db.query("SELECT WISH_ID, SEEN_ON, PRICE FROM WISH_PRICES WHERE USER_ID = ? ORDER BY SEEN_ON", ps -> ps.setBytes(1, u),
                rs -> prices.computeIfAbsent(Ids.fromRaw(rs.getBytes(1)), k -> new ArrayList<>()).add(new Price(rs.getDate(2).toLocalDate(), rs.getBigDecimal(3))));
        return db.query("SELECT ID, TITLE, URL, VARIANT, TARGET_PRICE, LAST_STATUS, LAST_CHECK_AT, IN_STOCK FROM WISHES WHERE USER_ID = ? ORDER BY CREATED_AT DESC", ps -> ps.setBytes(1, u), rs -> {
            UUID id = Ids.fromRaw(rs.getBytes(1));
            Timestamp at = rs.getTimestamp(7);
            return new Wish(id, rs.getString(2), rs.getString(3), rs.getString(4), rs.getBigDecimal(5), WishService.flag(rs, 8), rs.getString(6),
                    at == null ? null : at.toInstant(), prices.getOrDefault(id, List.of()));
        });
    }

    @POST
    @Transactional
    public Response create(@Valid @NotNull WishReq r) {
        String url = url(r);
        Integer n = db.queryOne("SELECT COUNT(*) FROM WISHES WHERE USER_ID = ?", ps -> ps.setBytes(1, Ids.toRaw(user.id())), rs -> rs.getInt(1));
        if (n >= MAX_WISHES) throw new ConflictException("Caben " + MAX_WISHES + " deseos. Borra alguno que ya no quieras.");
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO WISHES (TITLE, URL, VARIANT, TARGET_PRICE, ID, USER_ID) VALUES (?, ?, ?, ?, ?, ?)", ps -> bind(ps, r, url, id));
        if (r.price() != null) service.savePrice(user.id(), id, today(), r.price());
        return Response.status(201).entity(Map.of("id", id)).build();
    }

    /** Al cambiar el enlace, la talla o el precio se vuelve a leer la tienda y se puede volver a avisar. */
    @PUT
    @Path("/{id}")
    @Transactional
    public Response update(@PathParam("id") UUID id, @Valid @NotNull WishReq r) {
        String url = url(r);
        if (db.update("UPDATE WISHES SET TITLE = ?, URL = ?, VARIANT = ?, TARGET_PRICE = ?, LAST_CHECK_AT = NULL, LAST_STATUS = NULL, IN_STOCK = NULL, ALERTED = 0 WHERE ID = ? AND USER_ID = ?",
                ps -> bind(ps, r, url, id)) == 0) throw new NotFoundException();
        if (r.price() != null) service.savePrice(user.id(), id, today(), r.price());
        return Response.noContent().build();
    }

    @DELETE
    @Path("/{id}")
    public Response delete(@PathParam("id") UUID id) {
        if (db.update("DELETE FROM WISHES WHERE ID = ? AND USER_ID = ?", ps -> own(ps, id)) == 0) throw new NotFoundException();
        return Response.noContent().build();
    }

    /** Precio de hoy apuntado a mano. */
    @POST
    @Path("/{id}/prices")
    public Response addPrice(@PathParam("id") UUID id, @Valid @NotNull PriceReq r) {
        if (db.queryOne("SELECT 1 FROM WISHES WHERE ID = ? AND USER_ID = ?", ps -> own(ps, id), rs -> 1) == null) throw new NotFoundException();
        service.savePrice(user.id(), id, today(), r.price());
        return Response.noContent().build();
    }

    @POST
    @Path("/read")
    public Response read(@Valid @NotNull ReadReq r) {
        ShopClient.check(r.url());
        if (!CALLS.allow(user.id())) return tooMany();
        try {
            PriceReader.Reading p = PriceReader.read(shop.fetch(r.url()), r.variant());
            return Response.ok(new Proposal(p.price() == null ? "UNREADABLE" : p.variantFound() ? "OK" : "GENERAL", p.title(), p.price(), p.inStock(), p.variants())).build();
        } catch (ShopClient.ShopException e) {
            return Response.ok(new Proposal(e.status, null, null, null, List.of())).build();
        }
    }

    /** Revisa los míos que tocan (al abrir la pantalla), por si la tarea programada no ha pasado. */
    @POST
    @Path("/check")
    public Response check() {
        if (!CALLS.allow(user.id())) return tooMany();
        service.checkDue(user.id());
        return Response.noContent().build();
    }

    @GET
    @Path("/push")
    public Push pushKey() {
        return new Push(push.publicKey());
    }

    /** Activa los avisos en este dispositivo y manda uno para comprobar que llega. */
    @POST
    @Path("/push")
    public Response subscribe(@Valid @NotNull Device d) {
        if (push.publicKey() == null) throw new ConflictException("Los avisos no están activados en este servidor.");
        if (!PushClient.validEndpoint(d.endpoint()) || !PushClient.validKeys(d.p256dh(), d.auth())) throw new IllegalArgumentException("Este navegador no admite los avisos de FITona.");
        boolean known = db.queryOne("SELECT 1 FROM PUSH_SUBSCRIPTIONS WHERE ENDPOINT = ? AND USER_ID = ?", ps -> {
            ps.setString(1, d.endpoint());
            ps.setBytes(2, Ids.toRaw(user.id()));
        }, rs -> 1) != null;
        // Un dispositivo avisa a una sola cuenta: la última que lo activa.
        db.update("DELETE FROM PUSH_SUBSCRIPTIONS WHERE ENDPOINT = ?", ps -> ps.setString(1, d.endpoint()));
        Integer n = db.queryOne("SELECT COUNT(*) FROM PUSH_SUBSCRIPTIONS WHERE USER_ID = ?", ps -> ps.setBytes(1, Ids.toRaw(user.id())), rs -> rs.getInt(1));
        if (n >= MAX_DEVICES) throw new ConflictException("Ya tienes avisos en " + MAX_DEVICES + " dispositivos. Quítalos en alguno.");
        db.update("INSERT INTO PUSH_SUBSCRIPTIONS (USER_ID, ENDPOINT, P256DH, AUTH_SECRET) VALUES (?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(user.id()));
            ps.setString(2, d.endpoint());
            ps.setString(3, d.p256dh());
            ps.setString(4, d.auth());
        });
        if (!known) service.notify(user.id(), "Avisos activados", "Te escribiré cuando un deseo llegue a tu precio.");
        return Response.noContent().build();
    }

    @DELETE
    @Path("/push")
    public Response unsubscribe(@Valid @NotNull DeviceRef d) {
        db.update("DELETE FROM PUSH_SUBSCRIPTIONS WHERE ENDPOINT = ? AND USER_ID = ?", ps -> {
            ps.setString(1, d.endpoint());
            ps.setBytes(2, Ids.toRaw(user.id()));
        });
        return Response.noContent().build();
    }

    private void bind(PreparedStatement ps, WishReq r, String url, UUID id) throws SQLException {
        ps.setString(1, r.title().strip());
        ps.setString(2, url);
        ps.setString(3, blank(r.variant()));
        ps.setBigDecimal(4, r.target());
        ps.setBytes(5, Ids.toRaw(id));
        ps.setBytes(6, Ids.toRaw(user.id()));
    }

    private void own(PreparedStatement ps, UUID id) throws SQLException {
        ps.setBytes(1, Ids.toRaw(id));
        ps.setBytes(2, Ids.toRaw(user.id()));
    }

    private static Response tooMany() {
        return ProblemMapper.problem(429, "Demasiadas consultas", "Has mirado muchos precios seguidos. Prueba dentro de un rato.");
    }

    private static String url(WishReq r) {
        return blank(r.url()) == null ? null : ShopClient.check(r.url()).toString();
    }

    private static LocalDate today() {
        return LocalDate.now(ZoneId.of("Europe/Madrid"));
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }
}
