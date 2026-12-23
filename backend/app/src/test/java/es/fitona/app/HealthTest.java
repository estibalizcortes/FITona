package es.fitona.app;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Salud: cuaderno personal. Sueño que cruza la medianoche, tomas con estados, coincidencias sin causalidad, aislamiento. */
@QuarkusTest
class HealthTest {

    private static RequestSpecification as(UUID u) {
        return given().header("X-Dev-User", u.toString()).contentType(ContentType.JSON);
    }

    @Test
    void dailySymptomsSleepAndCoincidencesNeverClaimCauses() {
        UUID me = UUID.randomUUID();
        String today = LocalDate.now().toString();
        as(me).get("/api/v1/health/daily").then().body("mood", nullValue());
        as(me).body("{\"date\":\"" + today + "\",\"mood\":4,\"energy\":2,\"note\":\"Cansada\"}").put("/api/v1/health/daily").then().body("mood", equalTo(4)).body("stress", nullValue());
        as(me).body("{\"date\":\"" + today + "\",\"mood\":6}").put("/api/v1/health/daily").then().statusCode(400);
        // sueño que cruza la medianoche: 23:30 → 07:00 = 450 min
        as(me).body("{\"date\":\"" + today + "\",\"bed\":\"23:30\",\"wake\":\"05:30\",\"quality\":2}").put("/api/v1/health/sleep").then().body("minutes", equalTo(360));
        as(me).body("{\"date\":\"" + today + "\",\"bed\":\"23:30\",\"wake\":\"05:00\"}").put("/api/v1/health/sleep").then().body("minutes", equalTo(330));
        as(me).get("/api/v1/health/sleep").then().body("$", hasSize(1));
        as(me).body("{\"date\":\"" + today + "\",\"bed\":\"07:00\",\"wake\":\"07:00\"}").put("/api/v1/health/sleep").then().statusCode(400);
        String s = as(me).body("{\"date\":\"" + today + "\",\"time\":\"10:15\",\"name\":\"Dolor de cabeza\",\"intensity\":6,\"factors\":\"Dormí poco\"}").post("/api/v1/health/symptoms")
                .then().statusCode(201).body("intensity", equalTo(6)).extract().path("id");
        as(me).body("{\"date\":\"" + today + "\",\"name\":\"Dolor de cabeza\",\"intensity\":11}").post("/api/v1/health/symptoms").then().statusCode(400);
        as(me).body("{\"date\":\"" + today + "\",\"name\":\"Dolor de cabeza\",\"intensity\":4}").put("/api/v1/health/symptoms/" + s).then().body("intensity", equalTo(4));
        as(me).get("/api/v1/health/symptoms/summary").then().body("[0].name", equalTo("Dolor de cabeza")).body("[0].entries", equalTo(1));
        as(me).get("/api/v1/health/coincidences").then().body("[0]", containsString("solo una coincidencia"));
        as(me).get("/api/v1/report").then().statusCode(200).body("text", containsString("no son mediciones clínicas")).body("text", containsString("Dolor de cabeza"));
        UUID other = UUID.randomUUID();
        as(other).get("/api/v1/health/symptoms").then().body("$", empty());
        as(other).delete("/api/v1/health/symptoms/" + s).then().statusCode(404);
        as(other).get("/api/v1/health/sleep").then().body("$", empty());
    }

    @Test
    void medicationOnlyUsesSchedulesTheUserWroteAndTracksIntakeStates() {
        UUID me = UUID.randomUUID();
        String today = LocalDate.now().toString();
        String yesterday = LocalDate.now().minusDays(1).toString();
        String med = as(me).body("{\"name\":\"Medicamento de prueba\",\"dose\":\"1 comprimido\",\"schedule\":\"08:00,20:00\",\"startDate\":\"" + yesterday + "\"}").post("/api/v1/health/meds")
                .then().statusCode(201).extract().path("id");
        as(me).body("{\"name\":\"x\",\"schedule\":\"25:00\"}").post("/api/v1/health/meds").then().statusCode(400);
        as(me).body("{\"name\":\"Sin horario\"}").post("/api/v1/health/meds").then().statusCode(201);
        as(me).get("/api/v1/health/meds/day?date=" + today).then().body("$", hasSize(2)).body("[0].status", equalTo("PENDING")); // sin horario no se inventa ninguna toma
        as(me).get("/api/v1/health/meds/day?date=" + yesterday).then().body("[0].status", equalTo("NOT_RECORDED"));
        as(me).body("{\"medId\":\"" + med + "\",\"date\":\"" + today + "\",\"time\":\"08:00\",\"status\":\"TAKEN\"}").put("/api/v1/health/intakes").then().body("[0].status", equalTo("TAKEN")).body("[1].status", equalTo("PENDING"));
        as(me).body("{\"medId\":\"" + med + "\",\"date\":\"" + today + "\",\"time\":\"20:00\",\"status\":\"MISSED\"}").put("/api/v1/health/intakes").then().body("[1].status", equalTo("MISSED"));
        as(me).body("{\"medId\":\"" + med + "\",\"date\":\"" + today + "\",\"time\":\"08:00\",\"status\":\"CLEAR\"}").put("/api/v1/health/intakes").then().body("[0].status", equalTo("PENDING"));
        as(UUID.randomUUID()).body("{\"medId\":\"" + med + "\",\"date\":\"" + today + "\",\"time\":\"08:00\",\"status\":\"TAKEN\"}").put("/api/v1/health/intakes").then().statusCode(404);
        as(me).body("{\"name\":\"Medicamento de prueba\",\"active\":false}").put("/api/v1/health/meds/" + med).then().body("active", equalTo(false));
        as(me).get("/api/v1/health/meds").then().body("$", hasSize(1));
        as(me).get("/api/v1/health/meds?state=all").then().body("$", hasSize(2));
    }

    @Test
    void measuresAppointmentsAndRecords() {
        UUID me = UUID.randomUUID();
        String today = LocalDate.now().toString();
        as(me).get("/api/v1/health/measures/latest-weight").then().statusCode(204);
        as(me).body("{\"date\":\"" + today + "\",\"kind\":\"WEIGHT\",\"value\":64.5,\"unit\":\"kg\"}").post("/api/v1/health/measures").then().statusCode(201).body("unit", equalTo("kg"));
        as(me).body("{\"date\":\"" + today + "\",\"kind\":\"BLOOD_PRESSURE\",\"value\":120,\"unit\":\"mmHg\"}").post("/api/v1/health/measures").then().statusCode(400);
        as(me).get("/api/v1/health/measures/latest-weight").then().statusCode(200).body("value", equalTo(64.5f));
        String a = as(me).body("{\"date\":\"" + today + "\",\"specialty\":\"Dermatología\",\"questions\":\"¿Revisión anual?\"}").post("/api/v1/health/appts").then().statusCode(201).extract().path("id");
        as(me).get("/api/v1/health/appts").then().body("$", hasSize(1));
        as(me).body("{\"date\":\"" + today + "\",\"specialty\":\"Dermatología\",\"result\":\"Todo bien\",\"done\":true}").put("/api/v1/health/appts/" + a).then().body("done", equalTo(true));
        as(me).get("/api/v1/health/appts").then().body("$", empty());
        as(me).get("/api/v1/health/appts?state=done").then().body("[0].result", equalTo("Todo bien"));
        as(me).body("{\"kind\":\"ALLERGY\",\"title\":\"Polen\"}").post("/api/v1/health/records").then().statusCode(201);
        as(me).get("/api/v1/health/records").then().body("$", hasSize(1));
        as(UUID.randomUUID()).get("/api/v1/health/records").then().body("$", empty());
    }

    @Test
    void cycleDiaryKeepsFlowAndNotesPerDay() {
        UUID me = UUID.randomUUID();
        LocalDate d = LocalDate.now();
        String day = "{\"date\":\"" + d + "\",\"flow\":\"LIGHT\",\"note\":\"Me duele un poco\"}";
        as(me).body(day).put("/api/v1/health/cycle/days").then().statusCode(409);
        as(me).body("{\"cycleEnabled\":true}").put("/api/v1/health/settings").then().statusCode(200);
        as(me).body(day).put("/api/v1/health/cycle/days").then().statusCode(200).body("days", hasSize(1)).body("days[0].flow", equalTo("LIGHT")).body("days[0].note", equalTo("Me duele un poco"));
        as(me).body(day.replace("LIGHT", "MEDIUM")).put("/api/v1/health/cycle/days").then().body("days", hasSize(1)).body("days[0].flow", equalTo("MEDIUM"));
        as(me).body(day.replace("LIGHT", "RIVERS")).put("/api/v1/health/cycle/days").then().statusCode(400);
        as(me).get("/api/v1/report").then().body("text", containsString("sangrado medio. Me duele un poco"));
        as(me).get("/api/v1/report?include=health").then().body("text", not(containsString("sangrado")));
        as(me).body("{\"date\":\"" + d + "\"}").put("/api/v1/health/cycle/days").then().body("days", empty());
        as(UUID.randomUUID()).get("/api/v1/health/cycle").then().body("days", empty());
    }

    @Test
    void personReportSummarisesEveryModuleWithoutInventingDeficiencies() {
        UUID me = UUID.randomUUID();
        LocalDate d = LocalDate.now().minusDays(1);
        for (int k = 0; k < 2; k++) {
            as(me).body("{\"date\":\"" + d.minusDays(k) + "\",\"mood\":" + (3 + k) + ",\"stress\":4}").put("/api/v1/health/daily").then().statusCode(200);
            as(me).body("{\"date\":\"" + d.minusDays(k) + "\",\"bed\":\"" + (k == 0 ? "23:30" : "00:30") + "\",\"wake\":\"06:30\",\"quality\":3}").put("/api/v1/health/sleep").then().statusCode(200);
        }
        as(me).body("{\"date\":\"" + d + "\",\"kind\":\"BLOOD_PRESSURE\",\"value\":118,\"value2\":76,\"unit\":\"mmHg\"}").post("/api/v1/health/measures").then().statusCode(201);
        as(me).body("{\"date\":\"" + d + "\",\"kind\":\"NOTE\",\"body\":\"Estoy un poco estresada\"}").post("/api/v1/work/entries").then().statusCode(201);
        as(me).get("/api/v1/report?from=" + d.minusDays(5) + "&to=" + d).then().statusCode(200)
                .body("text", containsString("Ánimo: 3,5 de 5 (2 días)")).body("text", containsString("Estrés: 4 de 5")).body("text", containsString("Media: 6,5 h en 2 noches"))
                .body("text", containsString("acostarme: 00:00")).body("text", containsString("Tensión: 118/76 mmHg")).body("text", containsString("estresada")).body("text", containsString("Sin comidas apuntadas"));
        as(me).get("/api/v1/report?include=health&from=" + d.minusDays(5) + "&to=" + d).then().body("text", not(containsString("estresada")));
        as(me).get("/api/v1/report?from=2020-01-01&to=2022-01-01").then().statusCode(400);
    }
}
