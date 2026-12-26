package es.fitona.app.reading;

import com.fasterxml.jackson.annotation.JsonUnwrapped;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import es.fitona.app.api.ProblemMapper;
import es.fitona.app.ideas.IdeaSources;
import es.fitona.app.infra.ConflictException;
import es.fitona.app.infra.Db;
import es.fitona.app.infra.HourlyLimit;
import es.fitona.app.infra.Ids;
import es.fitona.app.security.CurrentUser;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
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
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.DateTimeException;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/** Lectura: la biblioteca de la persona, que entra con la exportación completa de Mistbook. Subirla otra vez actualiza; nunca duplica ni borra. */
@Path("/api/v1/reading")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class ReadingResource {

    private static final int MAX_CHARS = 5_000_000;
    private static final int MAX_BOOKS = 3000;
    private static final int COVER_BATCH = 6;
    /** Sin portada, se vuelve a intentar pasados 30 días: pudo ser un fallo pasajero o haberse publicado después. */
    private static final String NO_COVER = "USER_ID = ? AND COVER IS NULL AND (COVER_CHECKED_AT IS NULL OR COVER_CHECKED_AT < ?)";
    private static final HourlyLimit IMPORTS = new HourlyLimit(30);
    private static final HourlyLimit COVER_LOOKUPS = new HourlyLimit(120);
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("d/M/yyyy").withZone(ZoneId.of("Europe/Madrid"));

    public record Book(UUID id, boolean cover, @JsonUnwrapped MistbookBook data) {}

    public record Library(List<Book> books, Instant exportedAt, int coversPending) {}

    /**
     * Qué cambia (o ha cambiado) con el archivo. {@code missing}: están aquí y ya no en Mistbook; se conservan.
     * {@code repeated}: aparecen más de una vez en Mistbook con el mismo título y autor; pueden ser tomos o ediciones distintas y no se tocan.
     */
    public record Changes(boolean saved, Instant exportedAt, List<String> added, List<String> changed, int same, List<String> missing, List<String> repeated) {}

    /** {@code down}: Open Library no responde ahora; se puede seguir más tarde. */
    public record CoverStep(int found, int pending, boolean down) {}

    private record Stored(UUID id, String sourceId, String title, String key, boolean sameContent) {}

    @Inject
    Db db;

    @Inject
    CurrentUser user;

    @Inject
    ObjectMapper mapper;

    @Inject
    IdeaSources sources;

    @GET
    public Library library() {
        List<Book> books = db.query("SELECT ID, RAW_JSON, CASE WHEN COVER IS NULL THEN 0 ELSE 1 END FROM READING_BOOKS WHERE USER_ID = ? ORDER BY CREATED_AT, SOURCE_ID", ps -> ps.setBytes(1, me()),
                rs -> new Book(Ids.fromRaw(rs.getBytes(1)), rs.getInt(3) == 1, MistbookBook.of(read(rs.getString(2)))));
        return new Library(books, lastExport(), coversPending());
    }

    /** Sin {@code confirm} solo dice qué cambiaría; con él, lo guarda. */
    @POST
    @Path("/import")
    @Transactional
    public Response importLibrary(@QueryParam("confirm") boolean confirm, String body) {
        if (!IMPORTS.allow(user.id())) return ProblemMapper.problem(429, "Demasiados intentos", "Has subido muchos archivos seguidos. Prueba dentro de una hora.");
        if (body == null || body.length() > MAX_CHARS) return ProblemMapper.problem(413, "Archivo demasiado grande", "El archivo pasa de 5 MB: no parece una exportación de Mistbook.");
        JsonNode file = parse(body);
        Instant exportedAt = instant(file.path("exportedAt").asText(""));
        Map<String, JsonNode> incoming = new LinkedHashMap<>();
        Map<String, MistbookBook> parsed = new LinkedHashMap<>();
        for (JsonNode b : file.path("books")) {
            MistbookBook m = MistbookBook.of(b);
            if (m.sourceId() == null || m.title() == null) throw new IllegalArgumentException("Hay un libro sin título o sin identificador. No se ha guardado nada.");
            incoming.put(m.sourceId(), b);
            parsed.put(m.sourceId(), m);
        }

        Instant last = lastExport();
        if (last != null && exportedAt.isBefore(last)) {
            throw new ConflictException("Este archivo es del " + DAY.format(exportedAt) + " y ya tienes uno más reciente, del " + DAY.format(last) + ". No se ha cambiado nada.");
        }
        if (confirm) {
            // Va primero: bloquea la fila, así que dos subidas a la vez se guardan una detrás de otra.
            ((ObjectNode) file).remove("books");
            String extra = file.toString();
            Db.Binder values = ps -> {
                ps.setTimestamp(1, Timestamp.from(exportedAt));
                ps.setString(2, extra);
                ps.setBytes(3, me());
            };
            if (db.update("UPDATE READING_IMPORTS SET EXPORTED_AT = ?, EXTRA = ? WHERE USER_ID = ?", values) == 0) {
                db.update("INSERT INTO READING_IMPORTS (EXPORTED_AT, EXTRA, USER_ID) VALUES (?, ?, ?)", values);
            }
        }

        List<Stored> mine = db.query("SELECT ID, SOURCE_ID, RAW_JSON FROM READING_BOOKS WHERE USER_ID = ? ORDER BY CREATED_AT, SOURCE_ID", ps -> ps.setBytes(1, me()), rs -> {
            JsonNode raw = read(rs.getString(3));
            MistbookBook m = MistbookBook.of(raw);
            return new Stored(Ids.fromRaw(rs.getBytes(1)), rs.getString(2), m.title(), m.sameBookKey(), raw.equals(incoming.get(rs.getString(2))));
        });
        Map<String, Stored> bySource = mine.stream().collect(Collectors.toMap(Stored::sourceId, s -> s));
        // Mistbook identifica cada libro por su edición: si se cambia, llega con otro identificador y el anterior desaparece del archivo.
        List<Stored> missing = new ArrayList<>(mine.stream().filter(s -> !incoming.containsKey(s.sourceId())).toList());

        List<String> added = new ArrayList<>(), changed = new ArrayList<>();
        int same = 0;
        for (Map.Entry<String, MistbookBook> e : parsed.entrySet()) {
            String sourceId = e.getKey(), title = e.getValue().title(), raw = incoming.get(sourceId).toString();
            Stored s = bySource.get(sourceId);
            boolean otherEdition = false;
            if (s == null) {
                String key = e.getValue().sameBookKey();
                s = missing.stream().filter(x -> x.key().equals(key)).findFirst().orElse(null);
                otherEdition = missing.remove(s);
            }
            if (s == null) {
                added.add(title);
                if (confirm) db.update("INSERT INTO READING_BOOKS (ID, USER_ID, SOURCE_ID, RAW_JSON) VALUES (?, ?, ?, ?)", ps -> {
                    ps.setBytes(1, Ids.toRaw(UUID.randomUUID()));
                    ps.setBytes(2, me());
                    ps.setString(3, sourceId);
                    ps.setString(4, raw);
                });
            } else if (s.sameContent()) {
                same++;
            } else {
                changed.add(title);
                UUID id = s.id();
                // Otra edición puede tener otra portada: se vuelve a buscar.
                if (confirm) db.update("UPDATE READING_BOOKS SET SOURCE_ID = ?, RAW_JSON = ?" + (otherEdition ? ", COVER = NULL, COVER_CHECKED_AT = NULL" : "") + " WHERE ID = ? AND USER_ID = ?", ps -> {
                    ps.setString(1, sourceId);
                    ps.setString(2, raw);
                    ps.setBytes(3, Ids.toRaw(id));
                    ps.setBytes(4, me());
                });
            }
        }
        List<String> repeated = parsed.values().stream().collect(Collectors.groupingBy(MistbookBook::sameBookKey, LinkedHashMap::new, Collectors.toList()))
                .values().stream().filter(l -> l.size() > 1).map(l -> l.get(0).title()).toList();
        return Response.ok(new Changes(confirm, exportedAt, added, changed, same, missing.stream().map(Stored::title).toList(), repeated)).build();
    }

    @DELETE
    @Path("/books/{id}")
    public Response delete(@PathParam("id") UUID id) {
        if (db.update("DELETE FROM READING_BOOKS WHERE ID = ? AND USER_ID = ?", ps -> {
            ps.setBytes(1, Ids.toRaw(id));
            ps.setBytes(2, me());
        }) == 0) throw new NotFoundException();
        return Response.noContent().build();
    }

    /** Portadas de los libros que se están viendo (hasta 30 por petición). */
    @GET
    @Path("/covers")
    public Map<UUID, String> covers(@QueryParam("id") List<UUID> ids) {
        if (ids.isEmpty() || ids.size() > 30) throw new IllegalArgumentException("Pide entre 1 y 30 portadas.");
        Map<UUID, String> out = new LinkedHashMap<>();
        db.query("SELECT ID, COVER FROM READING_BOOKS WHERE USER_ID = ? AND COVER IS NOT NULL AND ID IN (" + "?, ".repeat(ids.size() - 1) + "?)", ps -> {
            ps.setBytes(1, me());
            for (int i = 0; i < ids.size(); i++) ps.setBytes(i + 2, Ids.toRaw(ids.get(i)));
        }, rs -> out.put(Ids.fromRaw(rs.getBytes(1)), rs.getString(2)));
        return out;
    }

    /** Busca en Open Library las portadas de unos pocos libros; la aplicación repite hasta que no queda ninguno. Solo salen el ISBN, el título y el autor. */
    @POST
    @Path("/covers/find")
    public Response findCovers() {
        if (!COVER_LOOKUPS.allow(user.id())) return ProblemMapper.problem(429, "Demasiadas búsquedas", "Has buscado muchas portadas seguidas. Sigue dentro de una hora.");
        Map<String, String[]> next = new LinkedHashMap<>();
        db.query("SELECT ID, RAW_JSON FROM READING_BOOKS WHERE " + NO_COVER + " ORDER BY CREATED_AT, SOURCE_ID FETCH FIRST " + COVER_BATCH + " ROWS ONLY", this::noCover, rs -> {
            MistbookBook m = MistbookBook.of(read(rs.getString(2)));
            return next.put(Ids.fromRaw(rs.getBytes(1)).toString(), new String[] {m.isbn(), m.title(), m.authors().isEmpty() ? null : m.authors().get(0)});
        });
        if (next.isEmpty()) return Response.ok(new CoverStep(0, 0, false)).build();
        Map<String, String> found = sources.covers(next);
        found.forEach((id, cover) -> db.update("UPDATE READING_BOOKS SET COVER = ?, COVER_CHECKED_AT = CURRENT_TIMESTAMP WHERE ID = ? AND USER_ID = ?", ps -> {
            ps.setString(1, cover);
            ps.setBytes(2, Ids.toRaw(UUID.fromString(id)));
            ps.setBytes(3, me());
        }));
        return Response.ok(new CoverStep((int) found.values().stream().filter(c -> c != null).count(), coversPending(), found.size() < next.size())).build();
    }

    // ---------- Ayudas ----------

    private byte[] me() {
        return Ids.toRaw(user.id());
    }

    private Instant lastExport() {
        return db.queryOne("SELECT EXPORTED_AT FROM READING_IMPORTS WHERE USER_ID = ?", ps -> ps.setBytes(1, me()), rs -> rs.getTimestamp(1).toInstant());
    }

    private void noCover(PreparedStatement ps) throws SQLException {
        ps.setBytes(1, me());
        ps.setTimestamp(2, Timestamp.from(Instant.now().minus(Duration.ofDays(30))));
    }

    private int coversPending() {
        return db.queryOne("SELECT COUNT(*) FROM READING_BOOKS WHERE " + NO_COVER, this::noCover, rs -> rs.getInt(1));
    }

    private JsonNode parse(String body) {
        JsonNode file;
        try {
            file = mapper.readTree(body);
        } catch (JsonProcessingException e) {
            throw new IllegalArgumentException("El archivo está dañado o incompleto. Expórtalo otra vez en Mistbook.");
        }
        if (!file.isObject() || !"mistbook-library-export".equals(file.path("format").asText()) || !file.path("books").isArray()) {
            throw new IllegalArgumentException("Este archivo no es una exportación de la biblioteca de Mistbook.");
        }
        if (file.path("version").asInt() != 3) {
            throw new IllegalArgumentException("Mistbook ha cambiado el formato de su archivo (versión " + file.path("version").asInt() + ") y FITona aún no lo conoce. No se ha cambiado nada.");
        }
        if (file.path("books").isEmpty()) throw new IllegalArgumentException("El archivo no trae ningún libro.");
        if (file.path("books").size() > MAX_BOOKS) throw new IllegalArgumentException("El archivo trae más de " + MAX_BOOKS + " libros.");
        return file;
    }

    private static Instant instant(String s) {
        try {
            return Instant.parse(s);
        } catch (DateTimeException e) {
            throw new IllegalArgumentException("El archivo no dice cuándo se exportó. Expórtalo otra vez en Mistbook.");
        }
    }

    private JsonNode read(String json) {
        try {
            return mapper.readTree(json);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Libro guardado ilegible", e);
        }
    }
}
