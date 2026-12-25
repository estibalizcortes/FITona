package es.fitona.app.wishes;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.math.BigDecimal;
import java.sql.Date;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.sql.Types;
import java.text.NumberFormat;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import org.jboss.logging.Logger;

/** Revisión de precios cada dos días y avisos. No usa la persona de la petición: también la lanza la tarea programada. */
@ApplicationScoped
public class WishService {

    private static final Logger LOG = Logger.getLogger(WishService.class);
    /** Algo menos de 48 h: la tarea diaria no pasa siempre a la misma hora. */
    private static final Duration EVERY = Duration.ofHours(44);
    private static final int MAX_PER_RUN = 40;

    record Row(UUID id, UUID user, String title, String url, String variant, BigDecimal target, Boolean inStock, boolean alerted) {}

    @Inject
    Db db;

    @Inject
    ShopClient shop;

    @Inject
    PushClient push;

    @Inject
    ObjectMapper mapper;

    private final AtomicBoolean running = new AtomicBoolean();

    /** Todas las personas. Si ya hay una revisión en marcha no empieza otra. */
    public void checkAllDue() {
        if (!running.compareAndSet(false, true)) return;
        try {
            checkDue(null);
        } finally {
            running.set(false);
        }
    }

    /** Los deseos con enlace que tocan ya; {@code user} null = de cualquiera. */
    public void checkDue(UUID user) {
        Timestamp limit = Timestamp.from(Instant.now().minus(EVERY));
        List<Row> due = db.query("SELECT ID, USER_ID, TITLE, URL, VARIANT, TARGET_PRICE, IN_STOCK, ALERTED FROM WISHES WHERE URL IS NOT NULL AND (LAST_CHECK_AT IS NULL OR LAST_CHECK_AT < ?)"
                + (user == null ? "" : " AND USER_ID = ?") + " ORDER BY LAST_CHECK_AT NULLS FIRST FETCH FIRST " + MAX_PER_RUN + " ROWS ONLY", ps -> {
            ps.setTimestamp(1, limit);
            if (user != null) ps.setBytes(2, Ids.toRaw(user));
        }, rs -> new Row(Ids.fromRaw(rs.getBytes(1)), Ids.fromRaw(rs.getBytes(2)), rs.getString(3), rs.getString(4), rs.getString(5), rs.getBigDecimal(6), flag(rs, 7), rs.getInt(8) == 1));
        for (Row w : due) {
            // Quien consigue marcarlo lo revisa: dos revisiones a la vez no repiten ni la consulta ni el aviso.
            int mine = db.update("UPDATE WISHES SET LAST_CHECK_AT = CURRENT_TIMESTAMP WHERE ID = ? AND (LAST_CHECK_AT IS NULL OR LAST_CHECK_AT < ?)", ps -> {
                ps.setBytes(1, Ids.toRaw(w.id()));
                ps.setTimestamp(2, limit);
            });
            if (mine == 0) continue;
            try {
                check(w);
            } catch (RuntimeException e) {
                LOG.warnf("No se pudo revisar un deseo (%s)", e.getClass().getSimpleName());
            }
        }
    }

    private void check(Row w) {
        String status;
        PriceReader.Reading r = null;
        try {
            r = PriceReader.read(shop.fetch(w.url()), w.variant());
            status = r.price() == null ? "UNREADABLE" : r.variantFound() ? "OK" : "GENERAL";
        } catch (ShopClient.ShopException e) {
            status = e.status;
        }
        if (r == null || r.price() == null) {
            save(w, status, w.inStock(), w.alerted());
            return;
        }
        savePrice(w.user(), w.id(), LocalDate.now(ZoneId.of("Europe/Madrid")), r.price());
        boolean available = !Boolean.FALSE.equals(r.inStock());
        boolean reached = r.price().compareTo(w.target()) <= 0;
        boolean alerted = reached && w.alerted();
        String size = w.variant() == null ? "" : r.variantFound() ? " Talla o modelo: " + w.variant() + "." : " No he podido comprobar tu talla (" + w.variant() + ").";
        if (reached && available && !alerted) {
            alerted = notify(w.user(), w.title() + ": " + eur(r.price()), "Ha llegado a tu precio (" + eur(w.target()) + ")." + size) > 0;
        } else if (Boolean.FALSE.equals(w.inStock()) && Boolean.TRUE.equals(r.inStock())) {
            notify(w.user(), w.title() + " vuelve a estar disponible", "Ahora cuesta " + eur(r.price()) + "." + size);
        }
        save(w, status, r.inStock(), alerted);
    }

    private void save(Row w, String status, Boolean inStock, boolean alerted) {
        db.update("UPDATE WISHES SET LAST_STATUS = ?, IN_STOCK = ?, ALERTED = ? WHERE ID = ?", ps -> {
            ps.setString(1, status);
            setFlag(ps, 2, inStock);
            ps.setInt(3, alerted ? 1 : 0);
            ps.setBytes(4, Ids.toRaw(w.id()));
        });
    }

    /** Un precio por día: el último que se ve sustituye al anterior. */
    public void savePrice(UUID user, UUID wish, LocalDate day, BigDecimal price) {
        if (updatePrice(wish, day, price) > 0) return;
        try {
            db.update("INSERT INTO WISH_PRICES (PRICE, WISH_ID, SEEN_ON, USER_ID) VALUES (?, ?, ?, ?)", ps -> {
                bindPrice(ps, wish, day, price);
                ps.setBytes(4, Ids.toRaw(user));
            });
        } catch (Db.DataAccessException e) {
            if (!e.isUnique()) throw e;
            updatePrice(wish, day, price);
        }
    }

    private int updatePrice(UUID wish, LocalDate day, BigDecimal price) {
        return db.update("UPDATE WISH_PRICES SET PRICE = ? WHERE WISH_ID = ? AND SEEN_ON = ?", ps -> bindPrice(ps, wish, day, price));
    }

    private static void bindPrice(PreparedStatement ps, UUID wish, LocalDate day, BigDecimal price) throws SQLException {
        ps.setBigDecimal(1, price);
        ps.setBytes(2, Ids.toRaw(wish));
        ps.setDate(3, Date.valueOf(day));
    }

    /** Sí, no o null (no se sabe). */
    static Boolean flag(ResultSet rs, int i) throws SQLException {
        int v = rs.getInt(i);
        return rs.wasNull() ? null : v == 1;
    }

    private static void setFlag(PreparedStatement ps, int i, Boolean v) throws SQLException {
        if (v == null) ps.setNull(i, Types.INTEGER);
        else ps.setInt(i, v ? 1 : 0);
    }

    /** Envía el aviso a todos los dispositivos de la persona y olvida los que ya no existen. Devuelve a cuántos ha llegado. */
    public int notify(UUID user, String title, String body) {
        if (push.publicKey() == null) return 0;
        String json;
        try {
            // Formato que entiende el service worker de Angular.
            json = mapper.writeValueAsString(Map.of("notification", Map.of("title", title, "body", body, "icon", "icons/icon-192.png", "lang", "es",
                    "data", Map.of("onActionClick", Map.of("default", Map.of("operation", "navigateLastFocusedOrOpen", "url", "/deseos"))))));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
        int sent = 0;
        for (String[] d : db.query("SELECT ENDPOINT, P256DH, AUTH_SECRET FROM PUSH_SUBSCRIPTIONS WHERE USER_ID = ?", ps -> ps.setBytes(1, Ids.toRaw(user)),
                rs -> new String[] {rs.getString(1), rs.getString(2), rs.getString(3)})) {
            PushClient.Result r = push.send(d[0], d[1], d[2], json);
            if (r == PushClient.Result.SENT) sent++;
            if (r == PushClient.Result.GONE) db.update("DELETE FROM PUSH_SUBSCRIPTIONS WHERE ENDPOINT = ?", ps -> ps.setString(1, d[0]));
        }
        return sent;
    }

    private static String eur(BigDecimal v) {
        return NumberFormat.getCurrencyInstance(Locale.of("es", "ES")).format(v);
    }
}
