package es.fitona.app.recognize;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsStringIgnoringCase;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** «¿Qué has comido?» sin clave de Gemini (como en las pruebas y en cualquier servidor sin configurar). */
@QuarkusTest
class RecognitionTest {

    private static RequestSpecification as(UUID u) {
        return given().header("X-Dev-User", u.toString()).contentType(ContentType.JSON);
    }

    @Test
    void textIsMatchedAgainstTheCatalogWithoutInventingQuantities() {
        as(UUID.randomUUID()).body("{\"text\":\"guisantes con taquitos de jamón\"}").post("/api/v1/diary/recognize")
                .then().statusCode(200)
                .body("source", equalTo("LOCAL"))
                .body("items", hasSize(2))
                .body("items[0].grams", nullValue())
                .body("items[0].candidates", not(empty()))
                .body("items[0].candidates[0].displayName", containsStringIgnoringCase("guisantes"))
                .body("items[1].candidates", not(empty()))
                .body("items[1].candidates[0].displayName", containsStringIgnoringCase("jamón"));
    }

    @Test
    void gramsWrittenInTheTextAreKept() {
        as(UUID.randomUUID()).body("{\"text\":\"200 g de arroz\"}").post("/api/v1/diary/recognize")
                .then().statusCode(200).body("items[0].grams", equalTo(200));
    }

    @Test
    void unknownFoodComesBackWithoutCandidates() {
        as(UUID.randomUUID()).body("{\"text\":\"zzzqqq\"}").post("/api/v1/diary/recognize")
                .then().statusCode(200).body("items[0].name", equalTo("zzzqqq")).body("items[0].candidates", empty());
    }

    @Test
    void rejectsEmptyOrInvalidRequests() {
        UUID me = UUID.randomUUID();
        as(me).body("{}").post("/api/v1/diary/recognize").then().statusCode(400);
        as(me).body("{\"text\":\"  \"}").post("/api/v1/diary/recognize").then().statusCode(400);
        as(me).body("{\"image\":\"AAAA\"}").post("/api/v1/diary/recognize").then().statusCode(400);
        as(me).body("{\"image\":\"AAAA\",\"mimeType\":\"text/html\"}").post("/api/v1/diary/recognize").then().statusCode(400);
        as(me).body("{\"image\":\"%%%\",\"mimeType\":\"image/jpeg\"}").post("/api/v1/diary/recognize").then().statusCode(400);
    }

    @Test
    void photoIsRefusedWhenGeminiIsNotConfigured() {
        as(UUID.randomUUID()).body("{\"image\":\"AAAA\",\"mimeType\":\"image/jpeg\"}").post("/api/v1/diary/recognize")
                .then().statusCode(409);
    }

    @Test
    void consentCanBeGrantedAndWithdrawn() {
        UUID me = UUID.randomUUID();
        as(me).get("/api/v1/diary/recognize/status").then().statusCode(200).body("available", equalTo(false)).body("consent", equalTo(false));
        as(me).post("/api/v1/diary/recognize/consent").then().statusCode(200).body("consent", equalTo(true));
        as(me).post("/api/v1/diary/recognize/consent").then().statusCode(200).body("consent", equalTo(true));
        as(me).delete("/api/v1/diary/recognize/consent").then().statusCode(200).body("consent", equalTo(false));
        // Cada persona tiene el suyo.
        as(UUID.randomUUID()).get("/api/v1/diary/recognize/status").then().body("consent", equalTo(false));
    }

    @Test
    void needsAnAuthenticatedPerson() {
        given().contentType(ContentType.JSON).body("{\"text\":\"pan\"}").post("/api/v1/diary/recognize").then().statusCode(401);
    }
}
