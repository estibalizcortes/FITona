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
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Deporte: ritmo calculado, planificado ≠ realizado, series de fuerza con progresión, bachata propia y aislamiento. */
@QuarkusTest
class SportTest {

    @jakarta.inject.Inject
    es.fitona.app.infra.Db db;

    private static RequestSpecification as(UUID u) {
        return given().header("X-Dev-User", u.toString()).contentType(ContentType.JSON);
    }

    @Test
    void runPaceIsComputedAndPlannedIsNotDone() {
        UUID me = UUID.randomUUID();
        String today = LocalDate.now().toString();
        // 50 min / 10 km = 5:00/km = 300 s
        as(me).body("{\"date\":\"" + today + "\",\"status\":\"DONE\",\"type\":\"RUN\",\"durationMin\":50,\"distanceKm\":10,\"subtype\":\"Rodaje suave\",\"rpe\":5}").post("/api/v1/sport/sessions")
                .then().statusCode(201).body("paceSecPerKm", equalTo(300));
        as(me).body("{\"date\":\"" + today + "\",\"status\":\"DONE\",\"type\":\"RUN\",\"durationMin\":30}").post("/api/v1/sport/sessions").then().statusCode(201).body("paceSecPerKm", nullValue());
        as(me).body("{\"date\":\"" + today + "\",\"status\":\"DONE\",\"type\":\"RUN\"}").post("/api/v1/sport/sessions").then().statusCode(400);
        as(me).body("{\"date\":\"" + LocalDate.now().plusDays(2) + "\",\"status\":\"PLANNED\",\"type\":\"RUN\",\"durationMin\":40}").post("/api/v1/sport/sessions").then().statusCode(201);
        as(me).get("/api/v1/sport/stats").then().body("weekMinutes", equalTo(80)).body("weekSessions", equalTo(2)).body("longestRun.distanceKm", equalTo(10)).body("fastestRun.paceSecPerKm", equalTo(300))
                .body("nextPlanned", equalTo(LocalDate.now().plusDays(2).toString()));
        as(me).body("{\"date\":\"" + today.toString().replaceAll("^\\d{4}", "2020") + "\",\"status\":\"DONE\",\"type\":\"WALK\",\"durationMin\":90,\"maxHr\":151,\"kcal\":420,\"elevationM\":310}").post("/api/v1/sport/sessions")
                .then().statusCode(201).body("maxHr", equalTo(151)).body("kcal", equalTo(420)).body("elevationM", equalTo(310)).body("avgHr", nullValue());
        // todo el historial, no solo los últimos 90 días; lo planificado no suma y lo desconocido es null
        as(me).get("/api/v1/sport/stats").then().body("total.sessions", equalTo(3)).body("total.minutes", equalTo(170)).body("total.kcal", equalTo(420)).body("total.steps", nullValue())
                .body("total.since", equalTo("2020" + today.substring(4))).body("years.year", equalTo(java.util.List.of(2020, LocalDate.now().getYear()))).body("byDay.sum()", equalTo(2))
                .body("byType.find { it.type == 'WALK' }.minutes", equalTo(90)).body("bests", empty());
        // pasos y mejores tiempos solo entran por una importación en la base
        db.update("UPDATE SPORT_SESSIONS SET STEPS = 9000, BEST_5K_S = 1490 WHERE USER_ID = ? AND DURATION_MIN = 50", ps -> ps.setBytes(1, es.fitona.app.infra.Ids.toRaw(me)));
        as(me).get("/api/v1/sport/stats").then().body("total.steps", equalTo(9000)).body("bests", hasSize(1)).body("bests[0].meters", equalTo(5000)).body("bests[0].seconds", equalTo(1490)).body("bests[0].date", equalTo(today));
        as(me).body("{\"date\":\"" + today + "\",\"status\":\"DONE\",\"type\":\"WALK\",\"durationMin\":90,\"kcal\":0}").post("/api/v1/sport/sessions").then().statusCode(400);
        as(me).get("/api/v1/sport/sessions?status=PLANNED").then().body("$", hasSize(1));
    }

    @Test
    void strengthRoutinesSetsAndProgression() {
        UUID me = UUID.randomUUID();
        String today = LocalDate.now().toString();
        String routine = as(me).body("{\"name\":\"Rutina A\",\"kind\":\"STRENGTH\",\"items\":[{\"name\":\"Sentadilla\",\"sets\":3,\"reps\":8,\"weightKg\":40,\"restSec\":90},{\"name\":\"Plancha\",\"sets\":3,\"durationSec\":45}]}")
                .post("/api/v1/sport/routines").then().statusCode(201).body("items", hasSize(2)).extract().path("id");
        String s = as(me).body("{\"date\":\"" + today + "\",\"status\":\"DONE\",\"type\":\"STRENGTH\",\"durationMin\":55,\"routineId\":\"" + routine + "\",\"sets\":[{\"exercise\":\"Sentadilla\",\"setNo\":1,\"reps\":8,\"weightKg\":40},"
                + "{\"exercise\":\"Sentadilla\",\"setNo\":2,\"reps\":8,\"weightKg\":42.5}]}").post("/api/v1/sport/sessions").then().statusCode(201).body("routineName", equalTo("Rutina A")).extract().path("id");
        as(me).get("/api/v1/sport/sessions/" + s).then().body("sets", hasSize(2));
        as(me).get("/api/v1/sport/exercises/last?name=Sentadilla").then().body("$", hasSize(2)).body("[1].weightKg", equalTo(42.5f));
        as(me).get("/api/v1/sport/stats").then().body("strength.Sentadilla[0].maxWeightKg", equalTo(42.5f)).body("strength.Sentadilla[0].volumeKg", equalTo(660)).body("weekStrength", equalTo(1));
        // borrar la rutina no borra lo entrenado
        as(me).delete("/api/v1/sport/routines/" + routine).then().statusCode(204);
        as(me).get("/api/v1/sport/sessions/" + s).then().body("routineName", equalTo("Rutina A")).body("sets", hasSize(2));
    }

    @Test
    void bachataIsItsOwnActivityAndEverythingIsPrivate() {
        UUID me = UUID.randomUUID();
        String today = LocalDate.now().toString();
        String id = as(me).body("{\"date\":\"" + today + "\",\"status\":\"DONE\",\"type\":\"BACHATA\",\"subtype\":\"Clase\",\"durationMin\":90,\"techniques\":\"Giro doble\"}").post("/api/v1/sport/sessions").then().statusCode(201).extract().path("id");
        as(me).get("/api/v1/sport/stats").then().body("weekBachataHours", equalTo(1.5f)).body("byType[0].type", equalTo("BACHATA"));
        as(me).body("{\"date\":\"" + today + "\",\"status\":\"DONE\",\"type\":\"CUSTOM\",\"durationMin\":30}").post("/api/v1/sport/sessions").then().statusCode(400);
        UUID other = UUID.randomUUID();
        as(other).get("/api/v1/sport/sessions").then().body("$", empty());
        as(other).get("/api/v1/sport/sessions/" + id).then().statusCode(404);
        as(other).delete("/api/v1/sport/sessions/" + id).then().statusCode(404);
        as(other).body("{\"date\":\"" + today + "\",\"status\":\"DONE\",\"type\":\"STRENGTH\",\"routineId\":\"" + UUID.randomUUID() + "\"}").post("/api/v1/sport/sessions").then().statusCode(404);
    }
}
