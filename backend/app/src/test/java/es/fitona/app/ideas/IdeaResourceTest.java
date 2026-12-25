package es.fitona.app.ideas;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasKey;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import es.fitona.app.recognize.GeminiClient;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.QuarkusTestProfile;
import io.quarkus.test.junit.TestProfile;
import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Alternative;
import jakarta.inject.Inject;
import java.net.http.HttpRequest;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.Test;

/** Con YouTube y Gemini de mentira: nada sale a Internet. */
@QuarkusTest
@TestProfile(IdeaResourceTest.Fakes.class)
class IdeaResourceTest {

    static final List<String> SENT = new CopyOnWriteArrayList<>();
    static final List<String> DELETED = new CopyOnWriteArrayList<>();
    static volatile Path uploaded;
    static volatile String answer = "{}";
    private static final String LINK = "https://youtu.be/dQw4w9WgXcQ";

    public static class Fakes implements QuarkusTestProfile {
        @Override
        public Set<Class<?>> getEnabledAlternatives() {
            return Set.of(FakeSources.class, FakeGemini.class);
        }

        @Override
        public Map<String, String> getConfigOverrides() {
            return Map.of("fitona.google.api-key", "clave");
        }
    }

    @Alternative
    @ApplicationScoped
    public static class FakeSources extends IdeaSources {
        @Override
        protected JsonNode send(HttpRequest.Builder b) {
            String url = b.build().uri().toString();
            try {
                return mapper.readTree(url.contains("/oembed") && url.contains("youtube") ? "{\"title\":\"Tortilla jugosa\",\"author_name\":\"Cocina\"}"
                        : url.contains("/videos?") ? "{\"items\":[{\"snippet\":{\"description\":\"4 huevos y sal\"},\"contentDetails\":{\"duration\":\"PT2M5S\"}}]}"
                        : url.contains("/commentThreads?") ? "{\"items\":[{\"snippet\":{\"topLevelComment\":{\"snippet\":{\"textDisplay\":\"Con cebolla mejor\",\"authorDisplayName\":\"Pepa\"}}}}]}"
                        : url.contains("anilist") ? "{\"data\":{\"Page\":{\"media\":[{\"siteUrl\":\"https://anilist.co/anime/1\",\"title\":{\"romaji\":\"Frieren\"},\"startDate\":{\"year\":2023},\"episodes\":28},{\"siteUrl\":\"https://malo.es/1\",\"title\":{\"romaji\":\"X\"}}]}}}" : url.contains("wikipedia") ? "" : "{}");
            } catch (java.io.IOException e) {
                throw new IllegalStateException(e);
            }
        }

        @Override
        protected String image(String url) {
            return "data:image/jpeg;base64,/9j/AAAA";
        }
    }

    @Alternative
    @ApplicationScoped
    public static class FakeGemini extends GeminiClient {
        @Override
        public boolean enabled() {
            return true;
        }

        @Override
        public String generate(String body) {
            SENT.add(body);
            return answer;
        }

        @Override
        public Uploaded upload(Path file, String mime) {
            uploaded = file;
            assertTrue(Files.exists(file));
            return new Uploaded("files/abc", "https://generativelanguage.googleapis.com/v1beta/files/abc", mime);
        }

        @Override
        public void delete(Uploaded up) {
            DELETED.add(up.name());
        }
    }

    @Inject
    Db db;

    private static RequestSpecification as(UUID u) {
        return given().header("X-Dev-User", u.toString()).contentType(ContentType.JSON);
    }

    private static String create(UUID me, String url) {
        return as(me).body("{\"url\":\"" + url + "\"}").post("/api/v1/ideas").then().statusCode(201).extract().path("id");
    }

    private static void waitFor(UUID me, String id, String status) throws InterruptedException {
        for (int i = 0; i < 100; i++) {
            if (status.equals(as(me).get("/api/v1/ideas/" + id + "/read").then().extract().path("status"))) return;
            Thread.sleep(30);
        }
        throw new AssertionError("No llegó a " + status);
    }

    @Test
    void savesWhatYouTubeGivesAndProposesWithoutSaving() throws Exception {
        UUID me = UUID.randomUUID();
        String id = create(me, LINK);
        as(me).body("{\"url\":\"https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3\"}").post("/api/v1/ideas").then().statusCode(200).body("id", equalTo(id));
        as(me).get("/api/v1/ideas/" + id).then().body("title", equalTo("Tortilla jugosa")).body("author", equalTo("Cocina")).body("seconds", equalTo(125)).body("cover", equalTo("/9j/AAAA"))
                .body("texts.DESCRIPTION", equalTo("4 huevos y sal")).body("texts.COMMENT", equalTo("- Con cebolla mejor")).body("category", nullValue());

        as(me).body("{\"video\":true}").post("/api/v1/ideas/" + id + "/read").then().statusCode(403);
        as(me).post("/api/v1/ideas/ai/consent").then().statusCode(200).body("consent", equalTo(true));
        answer = "{\"category\":\"RECIPE\",\"title\":\"Tortilla\",\"items\":[{\"text\":\"4 huevos\",\"from\":\"DESCRIPTION\",\"quote\":\"4 huevos\"},{\"text\":\"1 kg de patatas\",\"from\":\"COMMENT\",\"quote\":\"1 kg\"}],"
                + "\"steps\":[{\"text\":\"Batir\",\"from\":\"VIDEO\",\"at\":\"00:12\"}],\"points\":[],\"works\":[],\"transcript\":\"Hola\"}";
        as(me).body("{\"video\":true}").post("/api/v1/ideas/" + id + "/read").then().statusCode(202);
        waitFor(me, id, "DONE");
        assertTrue(SENT.stream().anyMatch(s -> s.contains("https://www.youtube.com/watch?v=dQw4w9WgXcQ")));
        as(me).get("/api/v1/ideas/" + id + "/read").then().body("proposal.card.items", hasSize(1)).body("proposal.card.steps[0].at", equalTo("00:12")).body("proposal.title", equalTo("Tortilla"));
        as(me).get("/api/v1/ideas/" + id).then().body("card.items", hasSize(0)).body("texts", not(hasKey("VIDEO")));

        String card = "{\"summary\":null,\"servings\":null,\"items\":[{\"text\":\"5 huevos\",\"from\":\"USER\",\"at\":null}],\"steps\":[],\"points\":[],\"works\":[{\"title\":\"Dune\",\"type\":\"BOOK\",\"from\":\"USER\",\"found\":"
                + "{\"source\":\"Open Library\",\"url\":\"%s\",\"title\":\"Dune\",\"cover\":\"data:image/jpeg;base64,/9j/\",\"price\":9.5,\"seenOn\":\"2026-12-25\"}}],\"sources\":[\"VIDEO\"],\"done\":true}";
        String save = "{\"title\":\"Mi tortilla\",\"category\":\"RECIPE\",\"transcript\":\"Hola\",\"card\":" + card + "}";
        as(me).body(save.formatted("javascript:alert(1)")).put("/api/v1/ideas/" + id).then().statusCode(400);
        as(me).body(save.formatted("https://openlibrary.org/works/1")).put("/api/v1/ideas/" + id).then().statusCode(200).body("card.items[0].text", equalTo("5 huevos")).body("texts.VIDEO", equalTo("Hola"));
        as(me).get("/api/v1/ideas").then().body("[0].card.works[0].found.cover", nullValue()).body("[0].texts", nullValue()).body("[0].card.done", equalTo(true));
        as(me).get("/api/v1/ideas/" + id + "/read").then().body("status", equalTo("NONE"));
        as(me).get("/api/v1/me/export").then().statusCode(200).body(containsString("Mi tortilla"));
    }

    @Test
    void anUploadedVideoIsReadAndDeletedEverywhere() throws Exception {
        UUID me = UUID.randomUUID();
        String id = create(me, "https://www.instagram.com/reel/Cabc_12-x/");
        as(me).get("/api/v1/ideas/" + id).then().body("title", equalTo("Publicación de Instagram")).body("texts", equalTo(Map.of()));
        as(me).post("/api/v1/ideas/ai/consent");
        as(me).body("{\"video\":true}").post("/api/v1/ideas/" + id + "/read").then().statusCode(400);
        String up = as(me).post("/api/v1/ideas/uploads").then().statusCode(200).extract().path("id");
        byte[] head = {0, 0, 0, 24, 'f', 't', 'y', 'p', 'i', 's', 'o', 'm'};
        as(me).contentType("application/octet-stream").body("esto no es un vídeo".getBytes()).put("/api/v1/ideas/uploads/" + up + "?offset=0").then().statusCode(400);
        as(me).contentType("application/octet-stream").body(head).put("/api/v1/ideas/uploads/" + up + "?offset=0").then().statusCode(204);
        as(me).contentType("application/octet-stream").body(head).put("/api/v1/ideas/uploads/" + up + "?offset=0").then().statusCode(204);
        as(me).contentType("application/octet-stream").body(head).put("/api/v1/ideas/uploads/" + up + "?offset=99").then().statusCode(409);
        as(UUID.randomUUID()).contentType("application/octet-stream").body(head).put("/api/v1/ideas/uploads/" + up + "?offset=12").then().statusCode(404);
        answer = "{\"category\":\"CRAFT\",\"items\":[{\"text\":\"Lana\",\"from\":\"VIDEO\"}]}";
        as(me).body("{\"video\":false,\"upload\":\"" + up + "\",\"text\":\"Con lana roja\"}").post("/api/v1/ideas/" + id + "/read").then().statusCode(202);
        waitFor(me, id, "DONE");
        assertFalse(Files.exists(uploaded));
        assertTrue(DELETED.contains("files/abc"));
        as(me).get("/api/v1/ideas/" + id).then().body("texts.TEXT", equalTo("Con lana roja"));
    }

    @Test
    void youTubeTextsAreNotKeptMoreThanAllowed() {
        UUID me = UUID.randomUUID();
        String id = create(me, LINK);
        db.update("UPDATE IDEAS SET FETCHED_AT = ? WHERE ID = ?", ps -> {
            ps.setTimestamp(1, Timestamp.from(Instant.now().minusSeconds(29L * 86_400)));
            ps.setBytes(2, Ids.toRaw(UUID.fromString(id)));
        });
        given().post("/api/v1/jobs/wishes").then().statusCode(204);
        assertEquals(Integer.valueOf(0), db.<Integer>queryOne("SELECT COUNT(*) FROM IDEAS WHERE ID = ? AND (DESCRIPTION IS NOT NULL OR COMMENTS IS NOT NULL)", ps -> ps.setBytes(1, Ids.toRaw(UUID.fromString(id))), rs -> rs.getInt(1)));
        as(me).get("/api/v1/ideas/" + id).then().body("title", equalTo("Tortilla jugosa"));
    }

    @Test
    void searchesOutsideAndIsolatesUsers() {
        UUID me = UUID.randomUUID(), other = UUID.randomUUID();
        as(me).get("/api/v1/ideas/search?type=ANIME&q=frieren").then().statusCode(200).body("", hasSize(1)).body("[0].source", equalTo("AniList")).body("[0].info", equalTo("2023 · 28 episodios")).body("[0].seenOn", containsString("-"));
        as(me).get("/api/v1/ideas/search?type=MOVIE&q=dune").then().statusCode(424);
        String id = create(me, LINK);
        as(other).get("/api/v1/ideas/" + id).then().statusCode(404);
        as(other).get("/api/v1/ideas/" + id + "/read").then().statusCode(404);
        as(other).delete("/api/v1/ideas/" + id).then().statusCode(404);
        as(me).body("{}").post("/api/v1/ideas").then().statusCode(400);
        as(me).body("{\"url\":\"http://127.0.0.1/\"}").post("/api/v1/ideas").then().statusCode(400);
        as(me).delete("/api/v1/ideas/" + id).then().statusCode(204);
        as(me).get("/api/v1/ideas").then().body("", hasSize(0));
    }
}
