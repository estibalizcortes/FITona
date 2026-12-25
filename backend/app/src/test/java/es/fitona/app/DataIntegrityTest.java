package es.fitona.app;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import es.fitona.app.infra.Db;
import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import jakarta.inject.Inject;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.Test;

/** Integridad de los datos de la persona: copia completa, dinero sin duplicados ni saldos falsos, y nada que desaparezca en silencio. */
@QuarkusTest
class DataIntegrityTest {

    @Inject
    Db db;

    private static RequestSpecification as(UUID u) {
        return given().header("X-Dev-User", u.toString()).contentType(ContentType.JSON);
    }

    private static final String FOOD = "{\"name\":\"%s\",\"per100\":{\"energyKcal\":52,\"proteinG\":0.3,\"carbsG\":13.8,\"fatG\":0.2}}";

    private static long food(UUID u, String name) {
        return as(u).body(FOOD.formatted(name)).post("/api/v1/foods").then().statusCode(201).extract().jsonPath().getLong("food.variantId");
    }

    @Test
    void exportCoversEveryModuleWithoutInternalIdentifiers() {
        UUID me = UUID.randomUUID();
        String today = LocalDate.now().toString();
        as(me).body("{\"name\":\"Banco\",\"openingBalance\":10}").post("/api/v1/money/accounts").then().statusCode(201);
        as(me).body("{\"date\":\"" + today + "\",\"general\":4}").put("/api/v1/health/daily").then().statusCode(200);
        as(me).body("{\"title\":\"Informe\",\"dueDate\":\"" + today + "\"}").post("/api/v1/workspace/tasks").then().statusCode(201);
        as(me).body("{\"date\":\"" + today + "\",\"ml\":250}").post("/api/v1/water").then();
        var r = as(me).get("/api/v1/me/export").then().statusCode(200)
                .body("modules.money_accounts[0].name", equalTo("Banco")).body("modules.health_daily[0].log_date", equalTo(today))
                .body("modules.work_tasks[0].due_date", equalTo(today)).body("modules.water_logs", hasSize(1)).extract().asString();
        assertTrue(!r.contains("user_id") && !r.contains("password"));
        as(UUID.randomUUID()).get("/api/v1/me/export").then().body("modules.money_accounts", empty());
    }

    /** Si una migración añade una tabla con datos de la persona, hay que decidir si se exporta: esta prueba obliga a hacerlo. */
    @Test
    void everyTableWithPersonalDataIsExportedOrExplicitlyExcluded() {
        Set<String> tables = new TreeSet<>(db.query(db.postgres()
                ? "SELECT UPPER(table_name) FROM information_schema.columns WHERE UPPER(column_name) = 'USER_ID' AND table_schema = current_schema()"
                : "SELECT TABLE_NAME FROM ALL_TAB_COLUMNS WHERE COLUMN_NAME = 'USER_ID' AND OWNER = SYS_CONTEXT('USERENV','CURRENT_SCHEMA') AND TABLE_NAME NOT LIKE 'V\\_%' ESCAPE '\\'",
                ps -> { }, rs -> rs.getString(1)));
        tables.removeAll(es.fitona.app.account.ExportTables.MODULES);
        // Con apartado propio en la exportación.
        tables.removeAll(List.of("FOOD_LOG_ENTRIES", "NUTRITION_GOALS", "WORK_ENTRIES", "PERSONAL_ENTRIES", "USER_PREFERENCES", "TRAVEL_VISITS", "HABITS", "HABIT_LOGS", "USER_PROFILES"));
        // Credenciales, sesiones y contadores técnicos.
        tables.removeAll(List.of("USER_CREDENTIALS", "AUTH_SESSIONS", "PUSH_SUBSCRIPTIONS", "IDEMPOTENCY_KEYS", "USER_FOOD_USAGE", "USER_INTEGRATIONS", "AI_USAGE_EVENTS", "USER_DATA_REQUESTS", "USER_ENTITLEMENTS"));
        // Diseñadas en el esquema inicial, pero la aplicación aún no escribe en ellas.
        tables.removeAll(List.of("ACTIVITY_LOGS", "AI_ACTION_PROPOSALS", "ASSISTANT_MEMORIES", "BODY_MEASUREMENTS", "FOOD_FEEDBACK", "HOUSEHOLD_MEMBERS", "NUTRITION_TARGETS", "RECIPE_USER_STATES",
                "SAVED_MEALS", "USER_ALLERGENS", "USER_APPLIANCES", "USER_GOAL_INTENTS", "WELLBEING_ENTRIES"));
        assertEquals(Set.of(), tables);
    }

    @Test
    void archivingAnAccountDoesNotChangeTheAvailableBalance() {
        UUID me = UUID.randomUUID();
        String acc = as(me).body("{\"name\":\"Vieja\",\"openingBalance\":1000}").post("/api/v1/money/accounts").then().statusCode(201).extract().path("id");
        as(me).body("{\"date\":\"" + LocalDate.now() + "\",\"kind\":\"EXPENSE\",\"amount\":100,\"category\":\"Otros\",\"title\":\"x\",\"accountId\":\"" + acc + "\",\"fixed\":false}").post("/api/v1/money/tx").then().statusCode(201);
        double before = as(me).get("/api/v1/money/summary").jsonPath().getDouble("available");
        as(me).body("{\"name\":\"Vieja\",\"openingBalance\":1000,\"archived\":true}").put("/api/v1/money/accounts/" + acc).then().statusCode(200);
        assertEquals(900, before, 0.001);
        assertEquals(before, as(me).get("/api/v1/money/summary").jsonPath().getDouble("available"), 0.001);
    }

    @Test
    void simultaneousPaymentsRecordEachDateOnce() throws Exception {
        UUID me = UUID.randomUUID();
        LocalDate due = LocalDate.of(2027, 3, 10);
        String id = as(me).body("{\"title\":\"Alquiler\",\"kind\":\"EXPENSE\",\"amount\":500,\"category\":\"Vivienda\",\"period\":\"MONTHLY\",\"nextDate\":\"" + due + "\"}")
                .post("/api/v1/money/recurring").then().statusCode(201).extract().path("id");
        List<Callable<Integer>> taps = new ArrayList<>();
        for (int i = 0; i < 6; i++) taps.add(() -> as(me).post("/api/v1/money/recurring/" + id + "/pay").statusCode());
        try (var pool = Executors.newFixedThreadPool(6)) { for (var f : pool.invokeAll(taps)) assertEquals(200, f.get()); }
        List<String> dates = as(me).get("/api/v1/money/tx?from=2027-03-01&to=2028-03-01").jsonPath().getList("date");
        assertEquals(dates.size(), Set.copyOf(dates).size(), "fechas repetidas: " + dates);
        String next = as(me).get("/api/v1/money/recurring").jsonPath().getString("[0].nextDate");
        assertEquals(due.plusMonths(dates.size()).toString(), next); // tantos gastos como periodos adelantados
    }

    @Test
    void reopeningARecurringTaskDoesNotCloneTheNextOne() {
        UUID me = UUID.randomUUID();
        String body = "{\"title\":\"Copia\",\"dueDate\":\"2027-02-01\",\"recurrence\":\"WEEKLY\",\"status\":\"%s\"}";
        String t = as(me).body(body.formatted("TODO")).post("/api/v1/workspace/tasks").then().statusCode(201).extract().path("id");
        for (String s : List.of("DONE", "TODO", "DONE")) as(me).body(body.formatted(s)).put("/api/v1/workspace/tasks/" + t).then().statusCode(200);
        as(me).get("/api/v1/workspace/tasks?scope=open").then().body("$", hasSize(1));
    }

    @Test
    void aFoodCanBeDeletedOnceNoCurrentRecipeUsesItAndMealsSayWhatIsMissing() {
        UUID me = UUID.randomUUID();
        long a = food(me, "Uno");
        long b = food(me, "Dos");
        String recipe = as(me).body("{\"title\":\"R\",\"servings\":1,\"ingredients\":[{\"variantId\":" + a + ",\"quantity\":100,\"unitCode\":\"G\"}]}").post("/api/v1/recipes").then().statusCode(201).extract().path("id");
        String entry = as(me).body("{\"date\":\"" + LocalDate.now() + "\",\"mealSlot\":\"LUNCH\",\"items\":[{\"variantId\":" + a + ",\"quantity\":50,\"unitCode\":\"G\"},{\"variantId\":" + b + ",\"quantity\":50,\"unitCode\":\"G\"}]}")
                .post("/api/v1/diary/entries").then().statusCode(201).extract().path("id");
        as(me).delete("/api/v1/foods/" + a).then().statusCode(409);
        as(me).delete("/api/v1/recipes/" + recipe).then().statusCode(204);
        as(me).delete("/api/v1/foods/" + a).then().statusCode(204);
        as(me).body("{\"date\":\"" + LocalDate.now() + "\",\"mealSlot\":\"DINNER\"}").post("/api/v1/meals/" + entry + "/repeat").then().statusCode(400).body("detail", containsString("ya no está"));
        as(me).get("/api/v1/diary").then().body("entries", hasSize(1)).body("entries[0].items[0].displayName", not(equalTo(null))); // el histórico no cambia
    }

    @Test
    void csvBackupIsNotCutAtTheScreenLimit() {
        UUID me = UUID.randomUUID();
        as(me).get("/api/v1/money/accounts").then().statusCode(200); // crea la persona de prueba
        for (int i = 0; i < 1003; i++) {
            UUID id = UUID.randomUUID();
            db.update("INSERT INTO MONEY_TX (ID, USER_ID, TX_DATE, KIND, AMOUNT, CATEGORY, TITLE, FIXED) VALUES (?, ?, ?, 'EXPENSE', 1, 'Otros', 't', 0)", ps -> {
                ps.setBytes(1, es.fitona.app.infra.Ids.toRaw(id)); ps.setBytes(2, es.fitona.app.infra.Ids.toRaw(me)); ps.setObject(3, LocalDate.of(2026, 1, 5));
            });
        }
        assertEquals(1004, as(me).get("/api/v1/money/export").asString().lines().count());
    }

    @Test
    void travelAndHabitsArePrivateAndMarkingTwiceCountsOnce() {
        UUID me = UUID.randomUUID(), other = UUID.randomUUID();
        String today = LocalDate.now().toString();
        String trip = as(me).body("{\"country\":\"JP\",\"city\":\" Kioto \",\"wish\":true}").post("/api/v1/travel").then().statusCode(201).body("city", equalTo("Kioto")).extract().path("id");
        as(me).body("{\"country\":\"Japón\"}").post("/api/v1/travel").then().statusCode(400);
        as(other).get("/api/v1/travel").then().statusCode(200).body("", empty());
        as(other).delete("/api/v1/travel/" + trip).then().statusCode(404);
        String town = "{\"country\":\"ES\",\"city\":\"Carmona\",\"place\":\"41024\",\"date\":\"2025-08-04\",\"endDate\":\"%s\",\"note\":\"Me faltó la necrópolis\"}";
        String es = as(me).body(town.formatted("2025-08-04")).post("/api/v1/travel").then().statusCode(201).body("place", equalTo("41024")).extract().path("id");
        as(me).body(town.formatted("2025-08-12")).put("/api/v1/travel/" + es).then().statusCode(200);
        as(me).get("/api/v1/travel").then().body("find { it.id == '" + es + "' }.endDate", equalTo("2025-08-12")).body("find { it.id == '" + es + "' }.note", equalTo("Me faltó la necrópolis"));
        as(me).body(town.formatted("2025-08-01")).put("/api/v1/travel/" + es).then().statusCode(400);
        as(me).body("{\"country\":\"FR\",\"place\":\"41024\"}").post("/api/v1/travel").then().statusCode(400);
        as(other).body(town.formatted("2025-08-12")).put("/api/v1/travel/" + es).then().statusCode(404);
        as(me).delete("/api/v1/travel/" + es).then().statusCode(204);

        String habit = as(me).body("{\"title\":\"Leer\",\"module\":\"care\",\"days\":\"1111111\",\"priority\":\"NORMAL\"}").post("/api/v1/habits").then().statusCode(201).extract().path("id");
        as(me).body("{\"title\":\"Nunca\",\"module\":\"care\",\"days\":\"0000000\",\"priority\":\"NORMAL\"}").post("/api/v1/habits").then().statusCode(400);
        String mark = "{\"date\":\"" + today + "\",\"done\":true}";
        for (int i = 0; i < 2; i++) as(me).body(mark).put("/api/v1/habits/" + habit + "/log").then().statusCode(204);
        as(me).get("/api/v1/habits").then().body("[0].done", equalTo(List.of(today)));
        as(other).body(mark).put("/api/v1/habits/" + habit + "/log").then().statusCode(404);
        as(other).delete("/api/v1/habits/" + habit).then().statusCode(404);
        as(me).get("/api/v1/me/export").then().statusCode(200).body("travel[0].country", equalTo("JP")).body("habits[0].done", equalTo(List.of(today)));
    }
}
