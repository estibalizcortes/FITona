package es.fitona.app.recognize;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsStringIgnoringCase;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.nullValue;

import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.QuarkusTestProfile;
import io.quarkus.test.junit.TestProfile;
import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Alternative;
import java.math.BigDecimal;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Camino con IA, con un Gemini de mentira: nada sale a Internet. Comprueba consentimiento, propuesta y límites. */
@QuarkusTest
@TestProfile(RecognitionAiTest.FakeAi.class)
class RecognitionAiTest {

    public static class FakeAi implements QuarkusTestProfile {
        @Override
        public Set<Class<?>> getEnabledAlternatives() {
            return Set.of(FakeGemini.class);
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
        public List<MealGuesser.Guess> recognize(String text, byte[] image, String mimeType) {
            if ("falla".equals(text)) throw new AiException(424, "La IA no ha podido interpretarlo ahora. Prueba de nuevo o escríbelo.");
            return List.of(new MealGuesser.Guess("Guisantes", new BigDecimal("150")), new MealGuesser.Guess("Jamón serrano", null));
        }

        @Override
        public PhotoReader.Reading read(PhotoKind kind, List<PhotoReader.Image> images) {
            return new PhotoReader.Reading(List.of(new PhotoReader.Item(java.util.Map.of("title", kind + " " + images.size()), List.of())), false);
        }
    }

    private static RequestSpecification as(UUID u) {
        return given().header("X-Dev-User", u.toString()).contentType(ContentType.JSON);
    }

    private static final String PHOTO = "{\"image\":\"/9j/4AAQSkZJRgAB\",\"mimeType\":\"image/jpeg\"}";

    @Test
    void photoNeedsConsentThenReturnsAProposalNothingIsSaved() {
        UUID me = UUID.randomUUID();
        as(me).get("/api/v1/diary/recognize/status").then().body("available", equalTo(true)).body("consent", equalTo(false));
        as(me).body(PHOTO).post("/api/v1/diary/recognize").then().statusCode(403);
        as(me).post("/api/v1/diary/recognize/consent").then().body("consent", equalTo(true));
        as(me).body(PHOTO).post("/api/v1/diary/recognize").then().statusCode(200)
                .body("source", equalTo("AI"))
                .body("items", hasSize(2))
                .body("items[0].grams", equalTo(150))
                .body("items[0].candidates[0].displayName", containsStringIgnoringCase("guisantes"))
                .body("items[1].grams", nullValue());
        as(me).get("/api/v1/diary").then().body("entries", empty());
        as(me).delete("/api/v1/diary/recognize/consent").then().body("consent", equalTo(false));
        as(me).body(PHOTO).post("/api/v1/diary/recognize").then().statusCode(403);
    }

    @Test
    void textFallsBackToLocalParsingWhenTheAiFailsButAPhotoDoesNot() {
        UUID me = UUID.randomUUID();
        as(me).post("/api/v1/diary/recognize/consent");
        as(me).body("{\"text\":\"falla\"}").post("/api/v1/diary/recognize").then().statusCode(200)
                .body("source", equalTo("LOCAL")).body("items[0].name", equalTo("falla"));
        as(me).body("{\"text\":\"falla\",\"image\":\"iVBORw0KGgoAAAAA\",\"mimeType\":\"image/png\"}").post("/api/v1/diary/recognize")
                .then().statusCode(424).body("detail", not(equalTo("")));
    }

    @Test
    void aiCallsAreLimitedPerPerson() {
        UUID me = UUID.randomUUID();
        as(me).post("/api/v1/diary/recognize/consent");
        for (int i = 0; i < 20; i++) as(me).body(PHOTO).post("/api/v1/diary/recognize").then().statusCode(200);
        as(me).body(PHOTO).post("/api/v1/diary/recognize").then().statusCode(429);
    }

    private static final String TWO = "{\"images\":[{\"data\":\"/9j/4AAQSkZJRgAB\",\"mimeType\":\"image/jpeg\"},{\"data\":\"JVBERi0xLjcKJcfs\",\"mimeType\":\"application/pdf\"}]}";

    /** Cada categoría de datos tiene su permiso: autorizar los tiques no autoriza los informes médicos. */
    @Test
    void everyKindOfPhotoNeedsItsOwnConsent() {
        UUID me = UUID.randomUUID();
        as(me).body(TWO).post("/api/v1/photos/money").then().statusCode(403);
        as(me).post("/api/v1/photos/money/consent").then().body("consent", equalTo(true));
        as(me).body(TWO).post("/api/v1/photos/money").then().statusCode(200).body("items[0].fields.title", equalTo("MONEY 2"));
        for (String k : List.of("health", "medicine", "work", "care", "sport", "label")) as(me).body(TWO).post("/api/v1/photos/" + k).then().statusCode(403);
        as(UUID.randomUUID()).get("/api/v1/photos/money/status").then().body("consent", equalTo(false));
        as(me).delete("/api/v1/photos/money/consent").then().body("consent", equalTo(false));
        as(me).body(TWO).post("/api/v1/photos/money").then().statusCode(403);
    }

    @Test
    void onlyRealImagesOfAllowedTypesAreAccepted() {
        UUID me = UUID.randomUUID();
        as(me).post("/api/v1/photos/work/consent");
        for (String bad : List.of("{\"images\":[]}", "{}", TWO.replace("application/pdf", "text/html"), TWO.replace("application/pdf", "image/png"), TWO.replace("JVBERi0xLjcKJcfs", "@@@"),
                "{\"images\":[" + "{\"data\":\"/9j/4AAQSkZJRgAB\",\"mimeType\":\"image/jpeg\"},".repeat(4) + "{\"data\":\"/9j/4AAQSkZJRgAB\",\"mimeType\":\"image/jpeg\"}]}")) {
            as(me).body(bad).post("/api/v1/photos/work").then().statusCode(400);
        }
        as(me).get("/api/v1/photos/otracosa/status").then().statusCode(404);
    }
}
