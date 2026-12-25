package es.fitona.app.ideas;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import es.fitona.app.api.ProblemMapper;
import es.fitona.app.ideas.IdeaCard.Found;
import es.fitona.app.infra.ConflictException;
import es.fitona.app.infra.Db;
import es.fitona.app.infra.HourlyLimit;
import es.fitona.app.infra.Ids;
import es.fitona.app.recognize.AiGate;
import es.fitona.app.recognize.GeminiClient;
import es.fitona.app.recognize.PhotoReader;
import es.fitona.app.recognize.PhotoResource.ImageReq;
import es.fitona.app.security.CurrentUser;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;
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
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Inspiración: enlaces guardados, lo que se ha recuperado de ellos y su ficha (404 ante lo ajeno). La IA solo propone; guardar es siempre un PUT de la persona. */
@Path("/api/v1/ideas")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class IdeaResource {

    private static final String CONSENT = "AI_SHARE_IDEAS";
    private static final String CONSENT_VERSION = "ideas-1";
    private static final int MAX_IDEAS = 300;
    /** La API de YouTube no deja conservar sus datos más de 30 días sin renovarlos. */
    private static final Duration YOUTUBE_TTL = Duration.ofDays(28);
    private static final HourlyLimit LOOKUPS = new HourlyLimit(60);
    private static final String COLS = "ID, TITLE, AUTHOR, URL, PLATFORM, REF, CATEGORY, COVER, CARD, CREATED_AT, DESCRIPTION, COMMENTS, OWN_TEXT, TRANSCRIPT, DURATION_S, FETCHED_AT";

    /** {@code texts}: lo recuperado, por origen (DESCRIPTION, COMMENT, PAGE, TEXT, VIDEO); solo al abrir la ficha, null en la lista. */
    public record Idea(UUID id, String title, String author, String url, String platform, String ref, String category, String cover, IdeaCard card, Instant createdAt,
                       Map<String, String> texts, Integer seconds) {}

    public record NewReq(@Size(max = 2000) String url, @Size(max = 200) String title) {}

    public record SaveReq(@NotBlank @Size(max = 200) String title, @Size(max = 120) String author, @Pattern(regexp = "RECIPE|BOOKS|SCREEN|ANIME|CRAFT|TUTORIAL|OTHER") String category,
                          @NotNull @Valid IdeaCard card, @Size(max = 40_000) String transcript, @Size(max = 60_000) String cover) {}

    /** {@code video}: que la IA vea el vídeo de YouTube. {@code upload}: un vídeo ya subido por trozos. */
    public record ReadReq(boolean video, UUID upload, @Size(max = 20_000) String text, @Size(max = 4) @Valid List<@NotNull ImageReq> images) {}

    public record AiStatus(boolean available, boolean consent) {}

    @Inject
    Db db;

    @Inject
    CurrentUser user;

    @Inject
    ObjectMapper mapper;

    @Inject
    IdeaSources sources;

    @Inject
    IdeaJobs jobs;

    @Inject
    IdeaUploads uploads;

    @Inject
    GeminiClient gemini;

    @Inject
    AiGate gate;

    // shortcut: la lista lleva las miniaturas dentro (unos 15 KB cada una); servirlas aparte si alguien guarda cientos.
    @GET
    public List<Idea> list() {
        purge();
        return db.query("SELECT " + COLS + " FROM IDEAS WHERE USER_ID = ? ORDER BY CREATED_AT DESC", ps -> ps.setBytes(1, Ids.toRaw(user.id())), rs -> idea(rs, false));
    }

    @GET
    @Path("/{id}")
    public Idea get(@PathParam("id") UUID id) {
        purge();
        return find(id);
    }

    /** Guarda el enlace siempre, aunque de él no se pueda recuperar nada. El mismo enlace no se duplica: devuelve el que ya había. */
    @POST
    public Response create(@Valid @NotNull NewReq r) {
        IdeaLinks.Link link = blank(r.url()) == null ? new IdeaLinks.Link("NONE", null, null) : IdeaLinks.of(r.url());
        String title = blank(r.title());
        if (link.url() == null && title == null) throw new IllegalArgumentException("Pega un enlace o escribe un título.");
        if (link.url() != null) {
            UUID same = db.queryOne("SELECT ID FROM IDEAS WHERE USER_ID = ? AND URL = ? FETCH FIRST 1 ROWS ONLY", ps -> {
                ps.setBytes(1, Ids.toRaw(user.id()));
                ps.setString(2, link.url());
            }, rs -> Ids.fromRaw(rs.getBytes(1)));
            if (same != null) return Response.ok(find(same)).build();
        }
        Integer n = db.queryOne("SELECT COUNT(*) FROM IDEAS WHERE USER_ID = ?", ps -> ps.setBytes(1, Ids.toRaw(user.id())), rs -> rs.getInt(1));
        if (n >= MAX_IDEAS) throw new ConflictException("Caben " + MAX_IDEAS + " inspiraciones. Borra alguna que ya no quieras.");
        if (!LOOKUPS.allow(user.id())) return tooMany();
        IdeaSources.Info i = sources.info(link);
        UUID id = UUID.randomUUID();
        String name = title != null ? title : i.title() != null ? i.title() : switch (link.platform()) {
            case "YOUTUBE" -> "Vídeo de YouTube";
            case "TIKTOK" -> "Vídeo de TikTok";
            case "INSTAGRAM" -> "Publicación de Instagram";
            default -> "Página guardada";
        };
        db.update("INSERT INTO IDEAS (DESCRIPTION, COMMENTS, DURATION_S, FETCHED_AT, ID, USER_ID, TITLE, AUTHOR, URL, PLATFORM, REF, COVER) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", ps -> {
            bindInfo(ps, i);
            ps.setBytes(5, Ids.toRaw(id));
            ps.setBytes(6, Ids.toRaw(user.id()));
            ps.setString(7, name);
            ps.setString(8, i.author());
            ps.setString(9, link.url());
            ps.setString(10, link.platform());
            ps.setString(11, i.ref());
            ps.setString(12, i.cover());
        });
        return Response.status(201).entity(find(id)).build();
    }

    /** Lo que la persona ha confirmado o corregido. */
    @PUT
    @Path("/{id}")
    @Transactional
    public Idea save(@PathParam("id") UUID id, @Valid @NotNull SaveReq r) {
        if (blank(r.cover()) != null) AiGate.decode(r.cover(), "image/jpeg");
        String card;
        try {
            card = mapper.writeValueAsString(r.card());
        } catch (JsonProcessingException e) {
            throw new IllegalArgumentException("La ficha no es válida.");
        }
        if (db.update("UPDATE IDEAS SET TITLE = ?, AUTHOR = ?, CATEGORY = ?, CARD = ? WHERE ID = ? AND USER_ID = ?", ps -> {
            ps.setString(1, r.title().strip());
            ps.setString(2, blank(r.author()));
            ps.setString(3, r.category());
            ps.setString(4, card);
            own(ps, 5, id);
        }) == 0) throw new NotFoundException();
        // Sin transcripción o miniatura nuevas se conservan las que hubiera.
        if (blank(r.transcript()) != null) set("TRANSCRIPT", r.transcript().strip(), id);
        if (blank(r.cover()) != null) set("COVER", r.cover(), id);
        jobs.forget(user.id(), id);
        return find(id);
    }

    @DELETE
    @Path("/{id}")
    public Response delete(@PathParam("id") UUID id) {
        if (db.update("DELETE FROM IDEAS WHERE ID = ? AND USER_ID = ?", ps -> own(ps, 1, id)) == 0) throw new NotFoundException();
        jobs.forget(user.id(), id);
        return Response.noContent().build();
    }

    // ---------- Lectura con IA ----------

    @GET
    @Path("/ai/status")
    public AiStatus aiStatus() {
        return new AiStatus(gemini.enabled(), gate.consent(CONSENT));
    }

    @POST
    @Path("/ai/consent")
    public AiStatus grant() {
        gate.setConsent(CONSENT, CONSENT_VERSION, true);
        return aiStatus();
    }

    @DELETE
    @Path("/ai/consent")
    public AiStatus withdraw() {
        gate.setConsent(CONSENT, CONSENT_VERSION, false);
        return aiStatus();
    }

    /** Empieza a leer y responde enseguida; el resultado se consulta con GET. Lo escrito por la persona se guarda ya, para no perderlo. */
    @POST
    @Path("/{id}/read")
    public Response read(@PathParam("id") UUID id, @Valid @NotNull ReadReq r) {
        Idea i = find(id);
        if (blank(r.text()) != null) set("OWN_TEXT", r.text().strip(), id);
        if (!gemini.enabled()) return ProblemMapper.problem(409, "Lectura no disponible", "La lectura con IA no está activada en este servidor. Puedes escribir la ficha a mano.");
        if (!gate.consent(CONSENT)) return ProblemMapper.problem(403, "Falta tu permiso", "Antes de enviar nada a Google (Gemini) tienes que dar tu permiso.");
        if (i.platform().equals("YOUTUBE") && sources.hasGoogleKey() && !i.texts().containsKey("DESCRIPTION")) refresh(i);
        i = find(id);
        List<PhotoReader.Image> images = r.images() == null ? List.of() : r.images().stream().map(x -> new PhotoReader.Image(AiGate.decode(x.data(), x.mimeType()), x.mimeType())).toList();
        if (r.upload() != null) uploads.file(user.id(), r.upload());
        boolean youtube = r.video() && r.upload() == null && i.platform().equals("YOUTUBE") && i.ref() != null;
        Map<String, String> texts = new LinkedHashMap<>(i.texts());
        // Si se va a ver el vídeo, su transcripción anterior sobra.
        if (youtube || r.upload() != null) texts.remove("VIDEO");
        IdeaReader.Material m = new IdeaReader.Material(youtube ? "https://www.youtube.com/watch?v=" + i.ref() : null, null, youtube ? i.seconds() : null, images, texts);
        if (m.empty() && r.upload() == null) throw new IllegalArgumentException("Aún no tengo nada que leer. Aporta el vídeo, capturas o texto.");
        if (!gate.allowCall()) return tooMany();
        jobs.start(user.id(), id, m, r.upload(), i.title(), i.card().equals(IdeaCard.EMPTY) ? null : db.queryOne("SELECT CARD FROM IDEAS WHERE ID = ? AND USER_ID = ?", ps -> own(ps, 1, id), rs -> rs.getString(1)));
        return Response.status(202).entity(jobs.state(user.id(), id)).build();
    }

    /** La propuesta ya viene unida a lo guardado, sin tocar lo que había. NONE: no hay ninguna lectura en marcha. */
    @GET
    @Path("/{id}/read")
    public IdeaJobs.State state(@PathParam("id") UUID id) {
        Idea i = find(id);
        IdeaJobs.State s = jobs.state(user.id(), id);
        if (s == null) return new IdeaJobs.State("NONE", null, null);
        if (s.proposal() == null) return s;
        IdeaReader.Proposal p = s.proposal();
        boolean first = i.card().equals(IdeaCard.EMPTY);
        return new IdeaJobs.State(s.status(), new IdeaReader.Proposal(first && p.title() != null ? p.title() : i.title(), i.category() == null ? p.category() : i.category(), i.card().plus(p.card()), p.transcript(), p.partial()), null);
    }

    @DELETE
    @Path("/{id}/read")
    public Response discard(@PathParam("id") UUID id) {
        find(id);
        jobs.forget(user.id(), id);
        return Response.noContent().build();
    }

    @POST
    @Path("/uploads")
    public Map<String, Object> startUpload() {
        return Map.of("id", uploads.start(user.id()));
    }

    @PUT
    @Path("/uploads/{id}")
    @Consumes(MediaType.APPLICATION_OCTET_STREAM)
    public Response append(@PathParam("id") UUID id, @QueryParam("offset") @NotNull @PositiveOrZero Long offset, byte[] part) {
        uploads.append(user.id(), id, offset, part);
        return Response.noContent().build();
    }

    // ---------- Datos de fuera ----------

    @GET
    @Path("/search")
    public Response search(@QueryParam("type") @NotNull @Pattern(regexp = "BOOK|MOVIE|SERIES|ANIME|OTHER") String type, @QueryParam("q") @NotBlank @Size(max = 200) String q) {
        if (!LOOKUPS.allow(user.id())) return tooMany();
        List<Found> found = sources.search(type, q.strip());
        if (found == null) return ProblemMapper.problem(424, "Web no disponible", "La web donde lo busco no responde ahora. Prueba más tarde.");
        return Response.ok(found).build();
    }

    // ---------- Base de datos ----------

    /** Borra lo que YouTube no deja conservar. También lo hace la tarea diaria, para quien no vuelve a entrar. */
    void purge() {
        purge(db);
    }

    public static void purge(Db db) {
        db.update("UPDATE IDEAS SET DESCRIPTION = NULL, COMMENTS = NULL, FETCHED_AT = NULL WHERE PLATFORM = 'YOUTUBE' AND FETCHED_AT < ?", ps -> ps.setTimestamp(1, Timestamp.from(Instant.now().minus(YOUTUBE_TTL))));
    }

    private void refresh(Idea i) {
        IdeaSources.Info info = sources.info(new IdeaLinks.Link(i.platform(), i.ref(), i.url()));
        db.update("UPDATE IDEAS SET DESCRIPTION = ?, COMMENTS = ?, DURATION_S = ?, FETCHED_AT = ? WHERE ID = ? AND USER_ID = ?", ps -> {
            bindInfo(ps, info);
            own(ps, 5, i.id());
        });
    }

    private static void bindInfo(PreparedStatement ps, IdeaSources.Info i) throws SQLException {
        ps.setString(1, i.description());
        ps.setString(2, i.comments());
        ps.setObject(3, i.seconds() == null ? null : Math.min(i.seconds(), 999_999), java.sql.Types.INTEGER);
        ps.setTimestamp(4, Timestamp.from(Instant.now()));
    }

    /** {@code column}: siempre una constante de esta clase. */
    private void set(String column, String value, UUID id) {
        db.update("UPDATE IDEAS SET " + column + " = ? WHERE ID = ? AND USER_ID = ?", ps -> {
            ps.setString(1, value);
            own(ps, 2, id);
        });
    }

    private Idea find(UUID id) {
        Idea i = db.queryOne("SELECT " + COLS + " FROM IDEAS WHERE ID = ? AND USER_ID = ?", ps -> own(ps, 1, id), rs -> idea(rs, true));
        if (i == null) throw new NotFoundException();
        return i;
    }

    private Idea idea(ResultSet rs, boolean full) throws SQLException {
        UUID id = Ids.fromRaw(rs.getBytes(1));
        String platform = rs.getString(5), json = rs.getString(9);
        IdeaCard card;
        try {
            card = json == null ? IdeaCard.EMPTY : mapper.readValue(json, IdeaCard.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Ficha ilegible");
        }
        Timestamp created = rs.getTimestamp(10);
        Map<String, String> texts = null;
        if (full) {
            texts = new LinkedHashMap<>();
            put(texts, platform.equals("WEB") ? "PAGE" : "DESCRIPTION", rs.getString(11));
            put(texts, "COMMENT", rs.getString(12));
            put(texts, "TEXT", rs.getString(13));
            put(texts, "VIDEO", rs.getString(14));
        }
        int s = rs.getInt(15);
        return new Idea(id, rs.getString(2), rs.getString(3), rs.getString(4), platform, rs.getString(6), rs.getString(7), rs.getString(8), full ? card : card.light(), created.toInstant(), texts, s == 0 ? null : s);
    }

    private static void put(Map<String, String> m, String k, String v) {
        if (v != null && !v.isBlank()) m.put(k, v);
    }

    private void own(PreparedStatement ps, int at, UUID id) throws SQLException {
        ps.setBytes(at, Ids.toRaw(id));
        ps.setBytes(at + 1, Ids.toRaw(user.id()));
    }

    private static Response tooMany() {
        return ProblemMapper.problem(429, "Demasiadas consultas", "Has hecho muchas consultas seguidas. Prueba dentro de un rato.");
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }
}
