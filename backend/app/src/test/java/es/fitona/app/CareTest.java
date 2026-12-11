package es.fitona.app;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Cuidado personal: productos, rutinas, mañana/noche independientes, históricos que sobreviven y aislamiento. */
@QuarkusTest
class CareTest {

    private static RequestSpecification as(UUID u) {
        return given().header("X-Dev-User", u.toString()).contentType(ContentType.JSON);
    }

    private static String product(UUID u, String name, String cat) {
        return as(u).body("{\"name\":\"" + name + "\",\"category\":\"" + cat + "\",\"status\":\"IN_USE\"}").post("/api/v1/care/products").then().statusCode(201).extract().path("id");
    }

    @Test
    void morningAndNightAreIndependentAndHistoryOutlivesChanges() {
        UUID me = UUID.randomUUID();
        String today = LocalDate.now().toString();
        String limp = product(me, "Limpiador suave", "Limpiador facial");
        String vitc = product(me, "Vitamina C", "Sérum");
        String spf = product(me, "Protector solar", "Protector solar");
        String am = as(me).body("{\"name\":\"Mañana\",\"period\":\"AM\",\"steps\":[{\"productId\":\"" + limp + "\"},{\"productId\":\"" + vitc + "\"},{\"productId\":\"" + spf + "\"}]}")
                .post("/api/v1/care/routines").then().statusCode(201).body("steps", hasSize(3)).body("steps[0].productName", equalTo("Limpiador suave")).extract().path("id");
        // Sin registro todavía: no es incumplimiento
        as(me).get("/api/v1/care/day?date=" + today).then().body("am", nullValue()).body("pm", nullValue());
        // Mañana completa
        as(me).body("{\"date\":\"" + today + "\",\"period\":\"AM\",\"routineId\":\"" + am + "\",\"productIds\":[\"" + limp + "\",\"" + vitc + "\",\"" + spf + "\"]}")
                .put("/api/v1/care/log").then().statusCode(200).body("am.status", equalTo("DONE")).body("pm", nullValue());
        // Corregir la mañana: parcial
        as(me).body("{\"date\":\"" + today + "\",\"period\":\"AM\",\"routineId\":\"" + am + "\",\"productIds\":[\"" + limp + "\"]}").put("/api/v1/care/log").then().body("am.status", equalTo("PARTIAL"));
        // Noche: expresamente no realizada
        as(me).body("{\"date\":\"" + today + "\",\"period\":\"PM\",\"skipped\":true}").put("/api/v1/care/log").then().body("pm.status", equalTo("SKIPPED")).body("am.status", equalTo("PARTIAL"));
        as(me).body("{\"date\":\"" + today + "\",\"period\":\"PM\"}").put("/api/v1/care/log").then().statusCode(400);
        // Retirar el producto y renombrar la rutina no cambia lo que se usó ese día
        as(me).body("{\"name\":\"Limpiador suave\",\"category\":\"Limpiador facial\",\"status\":\"RETIRED\",\"retiredReason\":\"Me irritaba\"}").put("/api/v1/care/products/" + limp).then().statusCode(200);
        as(me).body("{\"name\":\"Rutina nueva\",\"period\":\"AM\",\"steps\":[{\"productId\":\"" + vitc + "\"}]}").put("/api/v1/care/routines/" + am).then().statusCode(200);
        as(me).get("/api/v1/care/day?date=" + today).then().body("am.productNames[0]", equalTo("Limpiador suave")).body("am.routineName", equalTo("Mañana"));
        as(me).get("/api/v1/care/products").then().body("$", hasSize(2));
        as(me).get("/api/v1/care/products?state=retired").then().body("$", hasSize(1)).body("[0].retiredReason", equalTo("Me irritaba"));
        as(me).get("/api/v1/care/products/" + limp + "/stats").then().body("uses", equalTo(1)).body("lastUsed", equalTo(today));
        // piel y calendario
        as(me).body("{\"date\":\"" + today + "\",\"dryness\":3,\"irritation\":4,\"note\":\"Rojez\"}").put("/api/v1/care/skin").then().body("irritation", equalTo(4)).body("oiliness", nullValue());
        as(me).get("/api/v1/care/calendar?month=" + YearMonth.now()).then().body("find { it.date == '" + today + "' }.am", equalTo("PARTIAL"))
                .body("find { it.date == '" + today + "' }.pm", equalTo("SKIPPED")).body("find { it.date == '" + today + "' }.skin", equalTo(true));
        as(me).get("/api/v1/care/history").then().body("$", hasSize(1));
        as(me).delete("/api/v1/care/log?date=" + today + "&period=PM").then().statusCode(204);
        as(me).get("/api/v1/care/day?date=" + today).then().body("pm", nullValue());
    }

    @Test
    void everythingIsPrivate() {
        UUID me = UUID.randomUUID();
        String p = product(me, "Crema", "Hidratante");
        UUID other = UUID.randomUUID();
        as(other).get("/api/v1/care/products").then().body("$", empty());
        as(other).body("{\"name\":\"x\",\"category\":\"y\",\"status\":\"IN_USE\"}").put("/api/v1/care/products/" + p).then().statusCode(404);
        as(other).body("{\"name\":\"R\",\"period\":\"AM\",\"steps\":[{\"productId\":\"" + p + "\"}]}").post("/api/v1/care/routines").then().statusCode(404);
        as(other).body("{\"date\":\"" + LocalDate.now() + "\",\"period\":\"AM\",\"productIds\":[\"" + p + "\"]}").put("/api/v1/care/log").then().statusCode(404);
        as(other).get("/api/v1/care/products/" + p + "/stats").then().statusCode(404);
    }
}
