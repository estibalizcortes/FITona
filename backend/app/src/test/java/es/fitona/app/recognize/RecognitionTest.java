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
    void quantityStatusDistinguishesConfirmedEstimatedAndUnknown() {
        UUID me = UUID.randomUUID();
        String apple = "{\"name\":\"Manzana de prueba\",\"per100\":{\"energyKcal\":50,\"carbsG\":12},"
                + "\"portions\":[{\"unitCode\":\"TBSP\",\"grams\":20,\"precision\":\"APPROXIMATE\"}]}";
        as(me).body(apple).post("/api/v1/foods").then().statusCode(201);
        as(me).body("{\"text\":\"200 g de manzana de prueba, 2 cucharadas de manzana de prueba, 3 cucharaditas de manzana de prueba, zzzqqq\"}")
                .post("/api/v1/diary/recognize").then().statusCode(200)
                .body("items[0].status", equalTo("CONFIRMED")).body("items[0].grams", equalTo(200))
                // 2 cucharadas x 20 g = 40 g: estimado, con la medida original conservada
                .body("items[1].status", equalTo("ESTIMATED")).body("items[1].grams", equalTo(40))
                .body("items[1].unitCode", equalTo("TBSP")).body("items[1].quantity", equalTo(2))
                // el alimento no tiene «cucharadita»: no se adivina
                .body("items[2].status", equalTo("UNKNOWN")).body("items[2].grams", nullValue())
                .body("items[2].unitCode", equalTo("TSP"))
                .body("items[3].status", equalTo("UNKNOWN")).body("items[3].grams", nullValue());
    }

    @Test
    void imageMustMatchItsDeclaredType() {
        UUID me = UUID.randomUUID();
        // «AAAA» (3 bytes) y un PNG declarado como JPEG se rechazan por firma.
        as(me).body("{\"image\":\"iVBORw0KGgoAAAAA\",\"mimeType\":\"image/jpeg\"}").post("/api/v1/diary/recognize").then().statusCode(400);
        as(me).body("{\"image\":\"AAAA\",\"mimeType\":\"image/jpeg\"}").post("/api/v1/diary/recognize").then().statusCode(400);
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
        as(UUID.randomUUID()).body("{\"image\":\"/9j/4AAQSkZJRgAB\",\"mimeType\":\"image/jpeg\"}").post("/api/v1/diary/recognize")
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
