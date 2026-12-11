package es.fitona.app;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Integración: objetivos con macros, favoritos, ciclo opcional, resumen por módulos, búsqueda global y calendario general. Todo aislado por persona. */
@QuarkusTest
class GlobalTest {

    private static final String PROFILE = "{\"sex\":\"F\",\"ageYears\":30,\"heightCm\":165,\"weightKg\":65,\"targetWeightKg\":65,"
            + "\"dailyActivity\":\"MODERATE\",\"jobType\":\"DESK\",\"sportHoursWeek\":3,\"mode\":\"MAINTAIN\"}";

    private static RequestSpecification as(UUID u) {
        return given().header("X-Dev-User", u.toString()).contentType(ContentType.JSON);
    }

    @Test
    void macroTargetsAreAutomaticExplainedAndOverridableWithoutExtremes() {
        UUID me = UUID.randomUUID();
        as(me).get("/api/v1/nutrition/targets").then().body("hasProfile", equalTo(false)).body("effective.kcal", nullValue());
        as(me).body(PROFILE).put("/api/v1/nutrition/profile").then().statusCode(200);
        var t = as(me).get("/api/v1/nutrition/targets").then().statusCode(200).body("hasProfile", equalTo(true)).body("auto.proteinG", equalTo(104)).extract();
        int kcal = t.path("auto.kcal");
        int fat = t.path("auto.fatG");
        org.junit.jupiter.api.Assertions.assertEquals((int) Math.round(kcal * 0.27 / 9), fat);
        as(me).get("/api/v1/nutrition/targets").then().body("explanation[0]", containsString("Mifflin-St Jeor"));
        as(me).body("{\"kcal\":900}").put("/api/v1/nutrition/targets").then().statusCode(400); // sin valores extremos
        as(me).body("{\"kcal\":2000,\"proteinG\":120}").put("/api/v1/nutrition/targets").then().body("effective.kcal", equalTo(2000)).body("effective.proteinG", equalTo(120)).body("effective.fatG", equalTo(fat));
        as(me).delete("/api/v1/nutrition/targets").then().body("effective.kcal", equalTo(kcal));
        as(UUID.randomUUID()).get("/api/v1/nutrition/targets").then().body("manual.kcal", nullValue());
    }

    @Test
    void favoriteMealsAreRecalculatedAndPrivate() {
        UUID me = UUID.randomUUID();
        String today = LocalDate.now().toString();
        long v = as(me).body("{\"name\":\"Avena de prueba\",\"per100\":{\"energyKcal\":380,\"carbsG\":60}}").post("/api/v1/foods").then().statusCode(201).extract().jsonPath().getLong("food.variantId");
        String e = as(me).body("{\"date\":\"" + today + "\",\"mealSlot\":\"BREAKFAST\",\"items\":[{\"variantId\":" + v + ",\"quantity\":50,\"unitCode\":\"G\"}]}").post("/api/v1/diary/entries").then().extract().path("id");
        String fav = as(me).body("{\"entryId\":\"" + e + "\",\"name\":\"Mi desayuno\"}").post("/api/v1/meals/favorites").then().statusCode(201).body("items", hasSize(1)).extract().path("id");
        as(me).body("{\"date\":\"" + LocalDate.now().plusDays(1) + "\",\"mealSlot\":\"BREAKFAST\"}").post("/api/v1/meals/favorites/" + fav + "/log").then().statusCode(200);
        as(me).get("/api/v1/diary?date=" + LocalDate.now().plusDays(1)).then().body("totals.nutrients.energyKcal.value", equalTo(190));
        UUID other = UUID.randomUUID();
        as(other).get("/api/v1/meals/favorites").then().body("$", empty());
        as(other).body("{\"entryId\":\"" + e + "\",\"name\":\"x\"}").post("/api/v1/meals/favorites").then().statusCode(404);
        as(other).body("{\"date\":\"" + today + "\",\"mealSlot\":\"LUNCH\"}").post("/api/v1/meals/favorites/" + fav + "/log").then().statusCode(404);
        as(me).delete("/api/v1/meals/favorites/" + fav).then().statusCode(204);
    }

    @Test
    void optionalCycleTrackingNeedsOptInAndPredictionIsLabelled() {
        UUID me = UUID.randomUUID();
        as(me).get("/api/v1/health/cycle").then().body("enabled", equalTo(false)).body("periods", empty());
        as(me).body("{\"startDate\":\"2026-01-01\"}").post("/api/v1/health/cycle").then().statusCode(409);
        as(me).body("{\"cycleEnabled\":true}").put("/api/v1/health/settings").then().body("enabled", equalTo(true));
        for (String d : new String[] {"2026-01-01", "2026-01-29", "2026-02-26", "2026-03-26"}) as(me).body("{\"startDate\":\"" + d + "\"}").post("/api/v1/health/cycle").then().statusCode(200);
        as(me).body("{\"startDate\":\"2026-04-01\",\"endDate\":\"2026-03-30\"}").post("/api/v1/health/cycle").then().statusCode(400);
        as(me).get("/api/v1/health/cycle").then().body("avgCycleDays", equalTo(28)).body("predictedNext", equalTo("2026-04-23")).body("disclaimer", containsString("no sirve como método anticonceptivo"));
        as(UUID.randomUUID()).get("/api/v1/health/cycle").then().body("periods", empty());
    }

    @Test
    void overviewSearchAndCalendarAreAggregatedPerPerson() {
        UUID me = UUID.randomUUID();
        String today = LocalDate.now().toString();
        String soon = LocalDate.now().plusDays(3).toString();
        as(me).body("{\"title\":\"Entregar informe zebra\",\"dueDate\":\"" + today + "\"}").post("/api/v1/workspace/tasks").then().statusCode(201);
        as(me).body("{\"date\":\"" + soon + "\",\"title\":\"Reunión zebra\"}").post("/api/v1/workspace/meetings").then().statusCode(201);
        as(me).body("{\"date\":\"" + soon + "\",\"specialty\":\"Dermatología zebra\"}").post("/api/v1/health/appts").then().statusCode(201);
        as(me).body("{\"date\":\"" + soon + "\",\"status\":\"PLANNED\",\"type\":\"RUN\",\"durationMin\":30}").post("/api/v1/sport/sessions").then().statusCode(201);
        as(me).body("{\"date\":\"" + today + "\",\"kind\":\"EXPENSE\",\"amount\":12.5,\"category\":\"Ocio\",\"title\":\"Cine zebra\"}").post("/api/v1/money/tx").then().statusCode(201);
        as(me).body("{\"name\":\"Crema zebra\",\"category\":\"Hidratante\",\"status\":\"IN_USE\"}").post("/api/v1/care/products").then().statusCode(201);
        as(me).get("/api/v1/overview").then().statusCode(200).body("work.dueTasks", equalTo(1)).body("money.expense", equalTo(12.5f)).body("food.entries", equalTo(0)).body("sport.nextPlanned", equalTo(soon));
        as(me).get("/api/v1/search?q=zebra").then().statusCode(200).body("module", hasItem("work")).body("module", hasItem("money")).body("module", hasItem("care")).body("module", hasItem("health")).body("kind", hasItem("Reunión"));
        as(me).get("/api/v1/search?q=z").then().body("$", empty());
        as(me).get("/api/v1/calendar?from=" + today + "&to=" + LocalDate.now().plusDays(10)).then().body("kind", hasItem("Cita médica")).body("kind", hasItem("Reunión")).body("kind", hasItem("Entrenamiento planificado")).body("kind", hasItem("Tarea"));
        UUID other = UUID.randomUUID();
        as(other).get("/api/v1/search?q=zebra").then().body("$", empty());
        as(other).get("/api/v1/calendar?from=" + today + "&to=" + LocalDate.now().plusDays(10)).then().body("$", empty());
        as(other).get("/api/v1/overview").then().body("work.dueTasks", equalTo(0));
        as(me).get("/api/v1/calendar?from=2020-01-01&to=2026-01-01").then().statusCode(400);
    }
}
