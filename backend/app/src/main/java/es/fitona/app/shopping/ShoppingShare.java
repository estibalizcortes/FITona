package es.fitona.app.shopping;

import es.fitona.app.infra.ConflictException;
import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import es.fitona.app.security.CurrentUser;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * Lista de la compra compartida. Cada cuenta tiene su lista personal (mismo identificador que la persona); al compartirla, otras personas entran con
 * un código que caduca y pasan a usar esa lista. Lo único que se comparte es la compra: nada del diario ni de otros módulos.
 */
@Path("/api/v1/shopping/share")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class ShoppingShare {

    private static final int MAX_MEMBERS = 8;
    private static final String LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sin 0, O, 1 ni I
    private static final SecureRandom RANDOM = new SecureRandom();

    /** {@code members}: el resto de personas de la lista; vacío si no se comparte con nadie. */
    public record Share(boolean owner, List<String> members) {}

    public record Code(String code, OffsetDateTime expiresAt) {}

    public record Join(@NotBlank @Size(max = 20) String code) {}

    @Inject
    Db db;

    @Inject
    CurrentUser user;

    static String shown(String name) { return name == null || name.isBlank() ? "Alguien de la lista" : name; }

    /** La lista que usa la persona: la compartida en la que está o, si no, la suya. */
    UUID listId() {
        UUID shared = db.queryOne("SELECT HOUSEHOLD_ID FROM HOUSEHOLD_MEMBERS WHERE USER_ID = ? AND MEMBER_ROLE = 'MEMBER'", ps -> ps.setBytes(1, me()), rs -> Ids.fromRaw(rs.getBytes(1)));
        return shared == null ? user.id() : shared;
    }

    Share current() {
        UUID list = listId();
        return new Share(list.equals(user.id()), db.query("SELECT p.DISPLAY_NAME FROM HOUSEHOLD_MEMBERS m LEFT JOIN USER_PROFILES p ON p.USER_ID = m.USER_ID "
                + "WHERE m.HOUSEHOLD_ID = ? AND m.USER_ID <> ? ORDER BY m.JOINED_AT", ps -> { ps.setBytes(1, Ids.toRaw(list)); ps.setBytes(2, me()); }, rs -> shown(rs.getString(1))));
    }

    /** Código nuevo para invitar; sirve para varias personas y deja sin efecto el anterior. */
    @POST
    @Transactional
    @Consumes(MediaType.WILDCARD)
    public Code invite() {
        if (!listId().equals(user.id())) throw new ConflictException("Solo puede invitar quien creó la lista.");
        ensureOwnList();
        db.update("INSERT INTO HOUSEHOLD_MEMBERS (HOUSEHOLD_ID, USER_ID, MEMBER_ROLE) SELECT ?, ?, 'OWNER' FROM HOUSEHOLDS h WHERE h.ID = ? "
                + "AND NOT EXISTS (SELECT 1 FROM HOUSEHOLD_MEMBERS m WHERE m.HOUSEHOLD_ID = h.ID AND m.USER_ID = ?)", ps -> { for (int i = 1; i <= 4; i++) ps.setBytes(i, me()); });
        db.update("DELETE FROM HOUSEHOLD_INVITATIONS WHERE HOUSEHOLD_ID = ?", ps -> ps.setBytes(1, me()));
        StringBuilder code = new StringBuilder();
        for (int i = 0; i < 8; i++) code.append(LETTERS.charAt(RANDOM.nextInt(LETTERS.length())));
        OffsetDateTime expires = OffsetDateTime.now().plusHours(48);
        db.update("INSERT INTO HOUSEHOLD_INVITATIONS (HOUSEHOLD_ID, TOKEN_HASH, CREATED_BY_USER_ID, EXPIRES_AT) VALUES (?, ?, ?, ?)", ps -> {
            ps.setBytes(1, me());
            ps.setString(2, hash(code.toString()));
            ps.setBytes(3, me());
            ps.setObject(4, expires);
        });
        return new Code(code.toString(), expires);
    }

    @POST
    @Path("/join")
    @Transactional
    public Share join(@NotNull @Valid Join req) {
        String code = req.code().toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]", "");
        UUID list = db.queryOne("SELECT HOUSEHOLD_ID FROM HOUSEHOLD_INVITATIONS WHERE TOKEN_HASH = ? AND EXPIRES_AT > ?", ps -> { ps.setString(1, hash(code)); ps.setObject(2, OffsetDateTime.now()); },
                rs -> Ids.fromRaw(rs.getBytes(1)));
        if (list == null) throw new IllegalArgumentException("Ese código no es válido o ha caducado. Pide uno nuevo.");
        if (list.equals(user.id())) throw new IllegalArgumentException("Es tu propia lista: pasa el código a la otra persona.");
        if (list.equals(listId())) return current();
        if (!current().members().isEmpty()) throw new ConflictException("Ya estás en una lista compartida. Sal de ella antes de entrar en otra.");
        int n = db.queryOne("SELECT COUNT(*) FROM HOUSEHOLD_MEMBERS WHERE HOUSEHOLD_ID = ?", ps -> ps.setBytes(1, Ids.toRaw(list)), rs -> rs.getInt(1));
        if (n >= MAX_MEMBERS) throw new ConflictException("La lista ya tiene " + MAX_MEMBERS + " personas.");
        db.update("DELETE FROM HOUSEHOLD_INVITATIONS WHERE HOUSEHOLD_ID = ?", ps -> ps.setBytes(1, me())); // sus propias invitaciones ya no llevan a su lista en uso
        db.update("INSERT INTO HOUSEHOLD_MEMBERS (HOUSEHOLD_ID, USER_ID, MEMBER_ROLE) VALUES (?, ?, 'MEMBER')", ps -> { ps.setBytes(1, Ids.toRaw(list)); ps.setBytes(2, me()); });
        return current();
    }

    /** Quien la creó deja de compartirla con todos; el resto solo sale. Cada cual vuelve a su lista personal. */
    @DELETE
    @Transactional
    public Share leave() {
        if (listId().equals(user.id())) {
            db.update("DELETE FROM HOUSEHOLD_INVITATIONS WHERE HOUSEHOLD_ID = ?", ps -> ps.setBytes(1, me()));
            db.update("DELETE FROM HOUSEHOLD_MEMBERS WHERE HOUSEHOLD_ID = ? AND MEMBER_ROLE = 'MEMBER'", ps -> ps.setBytes(1, me()));
        } else {
            db.update("DELETE FROM HOUSEHOLD_MEMBERS WHERE USER_ID = ? AND MEMBER_ROLE = 'MEMBER'", ps -> ps.setBytes(1, me()));
            dropOrphans(db);
        }
        return current();
    }

    /** Listas cuya creadora borró su cuenta y en las que ya no queda nadie. */
    public static void dropOrphans(Db db) {
        db.update("DELETE FROM HOUSEHOLDS WHERE CREATED_BY_USER_ID IS NULL AND NOT EXISTS (SELECT 1 FROM HOUSEHOLD_MEMBERS m WHERE m.HOUSEHOLD_ID = HOUSEHOLDS.ID)", ps -> { });
    }

    /** Cada cuenta tiene un hogar y una lista personales con su mismo identificador, creados la primera vez que hacen falta. */
    void ensureOwnList() {
        if (db.queryOne("SELECT 1 FROM SHOPPING_LISTS WHERE ID = ?", ps -> ps.setBytes(1, me()), rs -> 1) != null) return;
        for (String sql : List.of("INSERT INTO HOUSEHOLDS (ID, NAME, CREATED_BY_USER_ID) SELECT ?, 'Mi casa', ID FROM APP_USERS u WHERE u.ID = ? AND NOT EXISTS (SELECT 1 FROM HOUSEHOLDS h WHERE h.ID = u.ID)",
                "INSERT INTO SHOPPING_LISTS (ID, NAME, HOUSEHOLD_ID) SELECT ?, 'Compra', h.ID FROM HOUSEHOLDS h WHERE h.ID = ?")) {
            try {
                db.update(sql, ps -> { ps.setBytes(1, me()); ps.setBytes(2, me()); });
            } catch (Db.DataAccessException e) {
                if (!e.isUnique()) throw e;
            }
        }
    }

    private byte[] me() { return Ids.toRaw(user.id()); }

    private static String hash(String code) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(code.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
