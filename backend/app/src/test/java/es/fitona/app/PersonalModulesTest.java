package es.fitona.app;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Salud, Economía, Deporte y Cuidado personal. */
@QuarkusTest
class PersonalModulesTest {

    private static RequestSpecification as(UUID u) {
        return given().header("X-Dev-User", u.toString()).contentType(ContentType.JSON);
    }

    private static String body(String kind, String amount) {
        return "{\"kind\":\"" + kind + "\",\"date\":\"2026-12-05\",\"title\":\"Prueba\",\"amount\":" + amount + "}";
    }

    @Test
    void entriesAreValidatedPrivateAndExported() {
        UUID me = UUID.randomUUID();
        String id = as(me).body(body("EXPENSE", "12.50")).post("/api/v1/personal/money/entries").then().statusCode(201).extract().path("id");
        as(me).body(body("EXPENSE", "null")).post("/api/v1/personal/money/entries").then().statusCode(400);
        as(me).body(body("EXPENSE", "-1")).post("/api/v1/personal/money/entries").then().statusCode(400);
        as(me).body(body("RUN", "5")).post("/api/v1/personal/money/entries").then().statusCode(400);
        as(me).get("/api/v1/personal/money/entries").then().body("", hasSize(1));
        UUID other = UUID.randomUUID();
        as(other).get("/api/v1/personal/money/entries").then().body("", hasSize(0));
        as(other).delete("/api/v1/personal/money/entries/" + id).then().statusCode(404);
        as(me).get("/api/v1/me/export").then().body("personalEntries", hasSize(1));
        as(me).delete("/api/v1/personal/money/entries/" + id).then().statusCode(204);
    }

    @Test
    void healthDataNeedsExplicitConsent() {
        UUID me = UUID.randomUUID();
        as(me).body(body("RECORD", "1")).post("/api/v1/personal/health/entries").then().statusCode(400);
        as(me).post("/api/v1/personal/consent").then().statusCode(200).body("granted", equalTo(true));
        as(me).body(body("RECORD", "1")).post("/api/v1/personal/health/entries").then().statusCode(201);
    }
}
