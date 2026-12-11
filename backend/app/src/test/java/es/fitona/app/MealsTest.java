package es.fitona.app;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.greaterThan;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Repetir comidas, estadísticas por día, agua e ideas de cena con el catálogo (sin recetas propias). */
@QuarkusTest
class MealsTest {

    private static final String PROFILE = "{\"sex\":\"F\",\"ageYears\":30,\"heightCm\":165,\"weightKg\":65,\"targetWeightKg\":65,"
            + "\"dailyActivity\":\"MODERATE\",\"jobType\":\"DESK\",\"sportHoursWeek\":3,\"mode\":\"MAINTAIN\"}";

    private static RequestSpecification as(UUID u) {
        return given().header("X-Dev-User", u.toString()).contentType(ContentType.JSON);
    }

    @Test
    void dinnerIdeasComeFromTheCatalogEvenWithoutRecipes() {
        UUID me = UUID.randomUUID();
        as(me).body(PROFILE).put("/api/v1/nutrition/profile").then().statusCode(200);
        as(me).get("/api/v1/diary/dinner").then().statusCode(200).body("suggestions", empty())
                .body("ideas", not(empty())).body("ideas[0].items", not(empty())).body("ideas[0].kcal", greaterThan(0))
                .body("ideas[0].items[0].variantId", greaterThan(0));
        as(UUID.randomUUID()).get("/api/v1/diary/dinner").then().body("ideas", empty()); // sin perfil no se propone nada
    }

    @Test
    void repeatCopiesAMealAndStatsOnlyCountDaysWithRecords() {
        UUID me = UUID.randomUUID();
        String today = LocalDate.now().toString();
        long v = as(me).body("{\"name\":\"Arroz de prueba\",\"per100\":{\"energyKcal\":100,\"carbsG\":20}}").post("/api/v1/foods")
                .then().statusCode(201).extract().jsonPath().getLong("food.variantId");
        String id = as(me).body("{\"date\":\"" + today + "\",\"mealSlot\":\"LUNCH\",\"items\":[{\"variantId\":" + v
                + ",\"quantity\":200,\"unitCode\":\"G\"},{\"freeText\":\"Postre de casa\"}]}").post("/api/v1/diary/entries")
                .then().statusCode(201).extract().path("id");
        as(me).get("/api/v1/meals/recent").then().statusCode(200).body("$", hasSize(1)).body("[0].id", equalTo(id));
        String tomorrow = LocalDate.now().plusDays(1).toString();
        as(me).body("{\"date\":\"" + tomorrow + "\",\"mealSlot\":\"DINNER\"}").post("/api/v1/meals/" + id + "/repeat").then().statusCode(200);
        as(me).get("/api/v1/diary?date=" + tomorrow).then().body("entries", hasSize(1)).body("entries[0].mealSlot", equalTo("DINNER"))
                .body("entries[0].items", hasSize(2)).body("totals.nutrients.energyKcal.value", equalTo(200));
        as(me).get("/api/v1/meals/stats?from=" + LocalDate.now().minusDays(6) + "&to=" + today).then().statusCode(200)
                .body("days", hasSize(1)).body("days[0].kcal", equalTo(200)).body("days[0].incompleteItems", equalTo(1))
                .body("avgKcal", equalTo(200));
        // otra persona no puede repetir ni ver la comida
        UUID other = UUID.randomUUID();
        as(other).body("{\"date\":\"" + today + "\",\"mealSlot\":\"LUNCH\"}").post("/api/v1/meals/" + id + "/repeat").then().statusCode(404);
        as(other).get("/api/v1/meals/recent").then().body("$", empty());
        as(me).get("/api/v1/meals/stats?from=2020-01-01&to=2020-12-31").then().statusCode(400);
    }

    @Test
    void waterCanBeAddedAndUndoneAndIsPrivate() {
        UUID me = UUID.randomUUID();
        String today = LocalDate.now().toString();
        as(me).body("{\"date\":\"" + today + "\",\"ml\":250}").post("/api/v1/water").then().statusCode(200).body("totalMl", equalTo(250));
        String intake = as(me).body("{\"date\":\"" + today + "\",\"ml\":500}").post("/api/v1/water").then().body("totalMl", equalTo(750))
                .extract().path("intakes[1].id");
        as(me).body("{\"date\":\"" + today + "\",\"ml\":0}").post("/api/v1/water").then().statusCode(400);
        as(UUID.randomUUID()).delete("/api/v1/water/" + intake).then().statusCode(404);
        as(me).delete("/api/v1/water/" + intake).then().statusCode(204);
        as(me).get("/api/v1/water?date=" + today).then().body("totalMl", equalTo(250));
    }

    @Test
    void anEntryCanBeCorrectedAndOldOneDisappears() {
        UUID me = UUID.randomUUID();
        String today = LocalDate.now().toString();
        long v = as(me).body("{\"name\":\"Pan de prueba\",\"per100\":{\"energyKcal\":250,\"carbsG\":50}}").post("/api/v1/foods")
                .then().statusCode(201).extract().jsonPath().getLong("food.variantId");
        String id = as(me).body("{\"date\":\"" + today + "\",\"mealSlot\":\"LUNCH\",\"items\":[{\"variantId\":" + v
                + ",\"quantity\":100,\"unitCode\":\"G\"}]}").post("/api/v1/diary/entries").then().extract().path("id");
        as(me).get("/api/v1/meals/" + id).then().statusCode(200).body("items[0].variantId", equalTo((int) v)).body("items[0].quantity", equalTo(100));
        as(me).body("{\"date\":\"" + today + "\",\"mealSlot\":\"DINNER\",\"items\":[{\"variantId\":" + v + ",\"quantity\":40,\"unitCode\":\"G\"}]}")
                .put("/api/v1/meals/" + id).then().statusCode(200);
        as(me).get("/api/v1/diary?date=" + today).then().body("entries", hasSize(1)).body("entries[0].mealSlot", equalTo("DINNER"))
                .body("totals.nutrients.energyKcal.value", equalTo(100));
        as(UUID.randomUUID()).body("{\"date\":\"" + today + "\",\"mealSlot\":\"DINNER\",\"items\":[{\"freeText\":\"x\"}]}")
                .put("/api/v1/meals/" + id).then().statusCode(404);
    }
}
