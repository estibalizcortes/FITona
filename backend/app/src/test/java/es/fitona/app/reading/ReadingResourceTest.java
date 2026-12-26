package es.fitona.app.reading;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import es.fitona.app.ideas.IdeaSources;
import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.QuarkusTestProfile;
import io.quarkus.test.junit.TestProfile;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import io.restassured.specification.RequestSpecification;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Alternative;
import jakarta.inject.Inject;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.Test;

/** Con Open Library de mentira: nada sale a Internet. Libros inventados. */
@QuarkusTest
@TestProfile(ReadingResourceTest.Fakes.class)
class ReadingResourceTest {

    static volatile boolean down;

    @Inject
    Db db;

    public static class Fakes implements QuarkusTestProfile {
        @Override
        public Set<Class<?>> getEnabledAlternatives() {
            return Set.of(FakeSources.class);
        }
    }

    @Alternative
    @ApplicationScoped
    public static class FakeSources extends IdeaSources {
        @Override
        public Map<String, String> covers(Map<String, String[]> books) {
            Map<String, String> out = new LinkedHashMap<>();
            if (!down) books.forEach((id, b) -> out.put(id, b[0] == null ? null : "data:image/jpeg;base64,/9j/" + b[0]));
            return out;
        }
    }

    private static final String FARO = book("9788400000011", "El faro", "read", ",\"rating\":4.25,\"review\":{\"text\":\"Me gustó\",\"hasSpoilers\":true}");
    private static final String NIEBLA = book("9788400000028", "Niebla", "wantToRead", "");

    private static String book(String isbn, String title, String status, String more) {
        return "{\"id\":\"" + isbn + "\",\"isbn\":\"" + isbn + "\",\"title\":\"" + title + "\",\"authors\":[\"Ana Prueba\"],\"readingStatus\":\"" + status + "\"" + more + "}";
    }

    private static String file(String day, String... books) {
        return "{\"format\":\"mistbook-library-export\",\"version\":3,\"exportedAt\":\"" + day + "T10:00:00Z\",\"lists\":[{\"name\":\"Playa\"}],\"books\":[" + String.join(",", books) + "]}";
    }

    private static RequestSpecification as(UUID u) {
        return given().header("X-Dev-User", u.toString()).contentType(ContentType.JSON);
    }

    private static ValidatableResponse load(UUID u, String file) {
        return as(u).body(file).post("/api/v1/reading/import?confirm=true").then();
    }

    private static ValidatableResponse library(UUID u) {
        return as(u).get("/api/v1/reading").then().statusCode(200);
    }

    @Test
    void uploadingTheWholeLibraryAgainNeverDuplicates() {
        UUID me = UUID.randomUUID();
        as(me).body(file("2026-12-01", FARO, NIEBLA)).post("/api/v1/reading/import").then().statusCode(200).body("saved", equalTo(false)).body("added", contains("El faro", "Niebla"));
        library(me).body("books", empty());
        load(me, file("2026-12-01", FARO, NIEBLA)).statusCode(200).body("saved", equalTo(true)).body("added", hasSize(2));
        load(me, file("2026-12-01", FARO, NIEBLA)).body("added", empty()).body("changed", empty()).body("same", equalTo(2));
        // Todo el archivo otra vez, con un libro terminado y otro nuevo.
        String done = book("9788400000028", "Niebla", "read", ",\"rating\":5");
        load(me, file("2026-12-08", done, FARO, book("9788400000035", "Sal", "reading", ""))).body("added", contains("Sal")).body("changed", contains("Niebla")).body("same", equalTo(1)).body("missing", empty());
        library(me).body("books", hasSize(3)).body("books.find { it.title == 'Niebla' }.status", equalTo("READ")).body("books.find { it.title == 'Niebla' }.rating", equalTo(5));
    }

    @Test
    void theSameBookWithAnotherEditionIsUpdatedNotRepeated() {
        UUID me = UUID.randomUUID();
        load(me, file("2026-12-01", FARO)).statusCode(200);
        String id = library(me).extract().path("books[0].id");
        as(me).post("/api/v1/reading/covers/find").then().statusCode(200).body("found", equalTo(1));
        load(me, file("2026-12-02", book("9788400000042", "El Faro", "read", ""))).body("added", empty()).body("changed", hasSize(1)).body("missing", empty());
        library(me).body("books", hasSize(1)).body("books[0].id", equalTo(id)).body("books[0].isbn", equalTo("9788400000042")).body("books[0].cover", equalTo(false)).body("coversPending", equalTo(1));
        // Si Mistbook tiene las dos a la vez, no se sabe si son tomos distintos: se conservan y se avisa.
        load(me, file("2026-12-03", FARO, book("9788400000042", "El Faro", "read", ""))).body("added", hasSize(1)).body("repeated", hasSize(1));
        library(me).body("books", hasSize(2));
    }

    @Test
    void twoUploadsAtOnceDoNotDuplicate() throws Exception {
        UUID me = UUID.randomUUID();
        load(me, file("2026-12-01", FARO)).statusCode(200);
        List<Callable<Integer>> taps = new ArrayList<>();
        for (int i = 0; i < 5; i++) taps.add(() -> load(me, file("2026-12-02", FARO, NIEBLA)).extract().statusCode());
        try (var pool = Executors.newFixedThreadPool(5)) { for (var f : pool.invokeAll(taps)) assertEquals(200, f.get()); }
        library(me).body("books", hasSize(2));
    }

    @Test
    void whatIsNoLongerInMistbookIsKeptUntilThePersonDeletesIt() {
        UUID me = UUID.randomUUID();
        load(me, file("2026-12-01", FARO, NIEBLA)).statusCode(200);
        load(me, file("2026-12-02", FARO)).body("missing", contains("Niebla"));
        String id = library(me).body("books", hasSize(2)).extract().path("books.find { it.title == 'Niebla' }.id");
        as(UUID.randomUUID()).delete("/api/v1/reading/books/" + id).then().statusCode(404);
        as(UUID.randomUUID()).get("/api/v1/reading/covers?id=" + id).then().statusCode(200).body("size()", equalTo(0));
        as(me).delete("/api/v1/reading/books/" + id).then().statusCode(204);
        library(me).body("books", hasSize(1));
        library(UUID.randomUUID()).body("books", empty()).body("exportedAt", nullValue());
    }

    @Test
    void anOlderFileOrOneThatIsNotFromMistbookChangesNothing() {
        UUID me = UUID.randomUUID();
        load(me, file("2026-12-05", FARO)).statusCode(200);
        load(me, file("2026-12-01", FARO, NIEBLA)).statusCode(409).body("detail", containsString("5/12/2026"));
        load(me, "{\"format\":\"otra\",\"books\":[]}").statusCode(400);
        load(me, file("2026-12-06", FARO).replace("\"version\":3", "\"version\":4")).statusCode(400).body("detail", containsString("versión 4"));
        load(me, file("2026-12-06", FARO).substring(0, 90)).statusCode(400);
        load(me, file("2026-12-06", NIEBLA, "{\"title\":\"Sin identificador\"}")).statusCode(400);
        load(me, file("2026-12-06", NIEBLA, "7")).statusCode(400);
        library(me).body("books", hasSize(1)).body("books[0].title", equalTo("El faro"));
    }

    @Test
    void unknownStaysUnknownAndNothingFromTheFileIsLost() {
        UUID me = UUID.randomUUID();
        load(me, file("2026-12-01", book("B0ASIN0001", "Luz\\u0000 y sal", "otro", ",\"pages\":0,\"rating\":9,\"dateFinished\":\"2024-01-04T23:00:00Z\",\"synopsis\":\"<p>Uno &amp; dos</p><script>x</script>\",\"raro\":{\"a\":1},\"readingSessions\":[{\"seconds\":90},{\"seconds\":30}]"))).statusCode(200);
        library(me).body("books[0].title", equalTo("Luz  y sal")).body("books[0].isbn", nullValue()).body("books[0].status", nullValue()).body("books[0].pages", nullValue()).body("books[0].rating", nullValue())
                .body("books[0].finished", equalTo("2024-01-05")).body("books[0].synopsis", equalTo("Uno & dos\nx")).body("books[0].readSeconds", equalTo(120));
        String all = as(me).get("/api/v1/me/export").then().statusCode(200).extract().asString();
        assertTrue(all.contains("raro") && all.contains("Playa"));
    }

    @Test
    void coversAreSearchedInSmallStepsAndCanBeResumed() {
        UUID me = UUID.randomUUID();
        List<String> many = new ArrayList<>(List.of(book("B0ASIN0001", "Sin ISBN", "read", "")));
        for (int i = 0; i < 7; i++) many.add(book("978840000010" + i, "Libro " + i, "read", ""));
        load(me, file("2026-12-01", many.toArray(String[]::new))).statusCode(200);
        down = true;
        as(me).post("/api/v1/reading/covers/find").then().statusCode(200).body("down", equalTo(true)).body("pending", equalTo(8));
        down = false;
        as(me).post("/api/v1/reading/covers/find").then().body("found", equalTo(6)).body("pending", equalTo(2));
        as(me).post("/api/v1/reading/covers/find").then().body("found", equalTo(1)).body("pending", equalTo(0)).body("down", equalTo(false));
        String id = library(me).extract().path("books.find { it.title == 'Libro 0' }.id");
        as(me).get("/api/v1/reading/covers?id=" + id).then().body("'" + id + "'", containsString("9788400000100"));
        as(me).get("/api/v1/reading/covers").then().statusCode(400);
        // El que se quedó sin portada se vuelve a intentar al cabo de un mes; los demás no.
        db.update("UPDATE READING_BOOKS SET COVER_CHECKED_AT = ? WHERE USER_ID = ?", ps -> {
            ps.setTimestamp(1, Timestamp.from(Instant.now().minus(Duration.ofDays(31))));
            ps.setBytes(2, Ids.toRaw(me));
        });
        library(me).body("coversPending", equalTo(1));
    }
}
