package es.fitona.app;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Trabajo: proyectos, tareas con estados y recurrencia, bloqueos, reuniones con acuerdos→tareas, informe semanal y aislamiento. */
@QuarkusTest
class WorkspaceTest {

    private static RequestSpecification as(UUID u) {
        return given().header("X-Dev-User", u.toString()).contentType(ContentType.JSON);
    }

    @Test
    void projectsTasksRecurrenceAndBlocks() {
        UUID me = UUID.randomUUID();
        String today = LocalDate.now().toString();
        String p = as(me).body("{\"name\":\"SITUA2\"}").post("/api/v1/workspace/projects").then().statusCode(201).extract().path("id");
        String t = as(me).body("{\"title\":\"Revisar incidencias\",\"projectId\":\"" + p + "\",\"priority\":\"HIGH\",\"dueDate\":\"" + today + "\",\"recurrence\":\"WEEKLY\"}")
                .post("/api/v1/workspace/tasks").then().statusCode(201).body("projectName", equalTo("SITUA2")).extract().path("id");
        String sub = as(me).body("{\"title\":\"Subtarea\",\"parentId\":\"" + t + "\"}").post("/api/v1/workspace/tasks").then().statusCode(201).body("parentId", equalTo(t)).extract().path("id");
        as(me).get("/api/v1/workspace/tasks?scope=today").then().body("$", hasSize(1)).body("[0].title", equalTo("Revisar incidencias"));
        // un bloqueo exige motivo
        as(me).body("{\"title\":\"Subtarea\",\"status\":\"BLOCK\"}").put("/api/v1/workspace/tasks/" + sub).then().statusCode(400);
        as(me).body("{\"title\":\"Subtarea\",\"status\":\"BLOCK\",\"blockReason\":\"Espero al cliente\"}").put("/api/v1/workspace/tasks/" + sub).then().body("status", equalTo("BLOCK")).body("blockReason", equalTo("Espero al cliente"));
        // completar una tarea recurrente crea la siguiente; la completada queda en el historial
        as(me).body("{\"title\":\"Revisar incidencias\",\"projectId\":\"" + p + "\",\"priority\":\"HIGH\",\"dueDate\":\"" + today + "\",\"recurrence\":\"WEEKLY\",\"status\":\"DONE\"}")
                .put("/api/v1/workspace/tasks/" + t).then().body("status", equalTo("DONE")).body("completedOn", equalTo(today));
        as(me).get("/api/v1/workspace/tasks?scope=open&project=" + p).then().body("title", org.hamcrest.Matchers.hasItem("Revisar incidencias")).body("find { it.title == 'Revisar incidencias' }.dueDate", equalTo(LocalDate.now().plusWeeks(1).toString()));
        as(me).get("/api/v1/workspace/tasks?scope=done").then().body("$", hasSize(1));
        as(me).body("{\"name\":\"SITUA2\",\"archived\":true}").put("/api/v1/workspace/projects/" + p).then().body("archived", equalTo(true));
        as(me).get("/api/v1/workspace/projects").then().body("$", empty());
        as(me).get("/api/v1/workspace/projects?state=all").then().body("$", hasSize(1)).body("[0].doneTasks", equalTo(1));
        UUID other = UUID.randomUUID();
        as(other).get("/api/v1/workspace/tasks?scope=all").then().body("$", empty());
        as(other).delete("/api/v1/workspace/tasks/" + sub).then().statusCode(404);
        as(other).body("{\"title\":\"x\",\"projectId\":\"" + p + "\"}").post("/api/v1/workspace/tasks").then().statusCode(404);
    }

    @Test
    void meetingAgreementsBecomeTasksAndTheReportOnlyUsesRealRecords() {
        UUID me = UUID.randomUUID();
        String today = LocalDate.now().toString();
        String m = as(me).body("{\"date\":\"" + today + "\",\"title\":\"Revisión semanal\",\"participants\":\"Ana, Luis\",\"agreements\":\"Enviar el informe\\nRevisar el visor\",\"decisions\":\"Posponer la migración\"}")
                .post("/api/v1/workspace/meetings").then().statusCode(201).extract().path("id");
        as(me).body("{\"text\":\"Enviar el informe\"}").post("/api/v1/workspace/meetings/" + m + "/task").then().statusCode(201).body("meetingId", equalTo(m));
        as(me).get("/api/v1/workspace/tasks").then().body("$", hasSize(1));
        as(me).get("/api/v1/workspace/report").then().body("text", containsString("Revisión semanal")).body("text", containsString("Posponer la migración"))
                .body("text", containsString("Enviar el informe"));
        as(UUID.randomUUID()).get("/api/v1/workspace/report").then().body("text", containsString("Sin notas."));
        as(UUID.randomUUID()).body("{\"text\":\"x\"}").post("/api/v1/workspace/meetings/" + m + "/task").then().statusCode(404);
        as(me).get("/api/v1/workspace/report?from=2020-01-01&to=2021-12-31").then().statusCode(400);
    }

    @Test
    void reportOfOneProjectOnlyCarriesWhatBelongsToIt() {
        UUID me = UUID.randomUUID();
        String a = as(me).body("{\"name\":\"Portal\",\"summary\":\"Rehacer el portal en Angular\"}").post("/api/v1/workspace/projects").then().statusCode(201).extract().path("id");
        String b = as(me).body("{\"name\":\"Pagos\"}").post("/api/v1/workspace/projects").then().statusCode(201).extract().path("id");
        as(me).body("{\"title\":\"Pantalla de inicio\",\"projectId\":\"" + a + "\",\"status\":\"TODO\",\"priority\":\"NORMAL\",\"recurrence\":\"NONE\"}").post("/api/v1/workspace/tasks").then().statusCode(201);
        as(me).body("{\"title\":\"Cuadrar recibos\",\"projectId\":\"" + b + "\",\"status\":\"TODO\",\"priority\":\"NORMAL\",\"recurrence\":\"NONE\"}").post("/api/v1/workspace/tasks").then().statusCode(201);
        String long_ = "Resumen de Granola. ".repeat(400).strip();
        as(me).body("{\"date\":\"" + java.time.LocalDate.now() + "\",\"title\":\"Seguimiento\",\"projectId\":\"" + a + "\",\"summary\":\"" + long_ + "\"}").post("/api/v1/workspace/meetings").then().statusCode(201).body("summary", equalTo(long_));
        as(me).get("/api/v1/workspace/report?project=" + a).then().statusCode(200).body("text", containsString("Resumen de «Portal»")).body("text", containsString("Rehacer el portal")).body("text", containsString("Pantalla de inicio"))
                .body("text", containsString("Resumen de Granola")).body("text", not(containsString("Cuadrar recibos"))).body("text", not(containsString("CUADERNO")));
        as(me).get("/api/v1/workspace/report").then().body("text", containsString("PORTAL")).body("text", containsString("PAGOS")).body("text", containsString("Cuadrar recibos"));
        as(UUID.randomUUID()).get("/api/v1/workspace/report?project=" + a).then().statusCode(404);
    }
}
