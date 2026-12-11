package es.fitona.app;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;

import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import io.quarkus.test.junit.QuarkusTest;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Suma del día y sugerencia de cena: determinista, sin perfil no inventa, y cada persona ve lo suyo. */
@QuarkusTest
class DinnerTest {

    private static final String PROFILE = "{\"sex\":\"F\",\"ageYears\":30,\"heightCm\":165,\"weightKg\":65,\"targetWeightKg\":65,"
            + "\"dailyActivity\":\"MODERATE\",\"jobType\":\"DESK\",\"sportHoursWeek\":3,\"mode\":\"MAINTAIN\"}";

    private static RequestSpecification as(UUID u) {
        return given().header("X-Dev-User", u.toString()).contentType(ContentType.JSON);
    }

    private static long food(UUID u, String name, int kcal) {
        return as(u).body("{\"name\":\"" + name + "\",\"per100\":{\"energyKcal\":" + kcal + ",\"carbsG\":10}}")
                .post("/api/v1/foods").then().statusCode(201).extract().jsonPath().getLong("food.variantId");
    }

    @Test
    void withoutProfileItAsksForOneAndSuggestsNothing() {
        UUID me = UUID.randomUUID();
        as(me).get("/api/v1/diary/dinner").then().statusCode(200).body("targetKcal", nullValue()).body("suggestions", empty());
    }

    @Test
    void sumsTheDayAndSuggestsOwnRecipesThatFit() {
        UUID me = UUID.randomUUID();
        String today = LocalDate.now().toString();
        long ligero = food(me, "Ligero de prueba", 100);
        long pesado = food(me, "Pesado de prueba", 400);
        as(me).body(PROFILE).put("/api/v1/nutrition/profile").then().statusCode(200);
        int target = as(me).get("/api/v1/nutrition/profile").path("target.target");
        // 300 g del alimento de 100 kcal/100 g = 300 kcal consumidos
        as(me).body("{\"date\":\"" + today + "\",\"mealSlot\":\"LUNCH\",\"items\":[{\"variantId\":" + ligero + ",\"quantity\":300,\"unitCode\":\"G\"}]}")
                .post("/api/v1/diary/entries").then().statusCode(201);
        as(me).body("{\"title\":\"Cena ligera\",\"servings\":1,\"ingredients\":[{\"variantId\":" + ligero + ",\"quantity\":300,\"unitCode\":\"G\"}]}")
                .post("/api/v1/recipes").then().statusCode(201);
        as(me).body("{\"title\":\"Cena enorme\",\"servings\":1,\"ingredients\":[{\"variantId\":" + pesado + ",\"quantity\":1000,\"unitCode\":\"G\"}]}")
                .post("/api/v1/recipes").then().statusCode(201);
        as(me).get("/api/v1/diary/dinner?date=" + today).then().statusCode(200)
                .body("consumedKcal", equalTo(300)).body("consumedComplete", equalTo(true))
                .body("remainingKcal", equalTo(target - 300))
                .body("suggestions", hasSize(1)).body("suggestions[0].title", equalTo("Cena ligera"));
        // Otra persona no ve nada de esto, y una fecha mal escrita se rechaza.
        as(UUID.randomUUID()).get("/api/v1/diary/dinner?date=" + today).then().body("entries", equalTo(0)).body("suggestions", empty());
        as(me).get("/api/v1/diary/dinner?date=ayer").then().statusCode(400);
    }

    @Test
    void freeTextEntriesMakeTheTotalAMinimumNeverAGuess() {
        UUID me = UUID.randomUUID();
        String today = LocalDate.now().toString();
        as(me).body(PROFILE).put("/api/v1/nutrition/profile").then().statusCode(200);
        as(me).body("{\"date\":\"" + today + "\",\"mealSlot\":\"LUNCH\",\"items\":[{\"freeText\":\"Algo en casa de mi madre\"}]}")
                .post("/api/v1/diary/entries").then().statusCode(201);
        as(me).get("/api/v1/diary/dinner?date=" + today).then().statusCode(200)
                .body("consumedKcal", nullValue()).body("remainingKcal", nullValue()).body("suggestions", empty());
    }
}
