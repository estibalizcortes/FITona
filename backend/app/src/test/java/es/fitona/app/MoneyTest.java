package es.fitona.app;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Economía: saldo, transferencias que no son gasto, presupuestos, pagos periódicos sin duplicar, objetivos y aislamiento. */
@QuarkusTest
class MoneyTest {

    /** Compara números JSON (entero o decimal) por valor. */
    private static org.hamcrest.Matcher<Object> n(double v) {
        return new org.hamcrest.BaseMatcher<>() {
            @Override public boolean matches(Object o) { return o instanceof Number x && Math.abs(x.doubleValue() - v) < 0.005; }
            @Override public void describeTo(org.hamcrest.Description d) { d.appendValue(v); }
        };
    }

    private static RequestSpecification as(UUID u) {
        return given().header("X-Dev-User", u.toString()).contentType(ContentType.JSON);
    }

    private static String tx(String date, String kind, String amount, String cat, String title, String acc, String to, boolean fixed) {
        return "{\"date\":\"" + date + "\",\"kind\":\"" + kind + "\",\"amount\":" + amount + ",\"category\":\"" + cat + "\",\"title\":\"" + title + "\""
                + (acc == null ? "" : ",\"accountId\":\"" + acc + "\"") + (to == null ? "" : ",\"toAccountId\":\"" + to + "\"") + ",\"fixed\":" + fixed + "}";
    }

    @Test
    void balancesTransfersBudgetsAndIsolation() {
        UUID me = UUID.randomUUID();
        String d = LocalDate.now().toString();
        String month = YearMonth.now().toString();
        String bank = as(me).body("{\"name\":\"Banco\",\"openingBalance\":1000}").post("/api/v1/money/accounts").then().statusCode(201).extract().path("id");
        String cash = as(me).body("{\"name\":\"Efectivo\",\"openingBalance\":50.5}").post("/api/v1/money/accounts").then().statusCode(201).extract().path("id");
        as(me).body(tx(d, "INCOME", "1500", "Nómina", "Nómina", bank, null, false)).post("/api/v1/money/tx").then().statusCode(201);
        as(me).body(tx(d, "EXPENSE", "400", "Vivienda", "Alquiler", bank, null, true)).post("/api/v1/money/tx").then().statusCode(201);
        String food = as(me).body(tx(d, "EXPENSE", "60.25", "Alimentación", "Súper", bank, null, false)).post("/api/v1/money/tx").then().extract().path("id");
        as(me).body(tx(d, "TRANSFER", "100", "Traspaso", "Retirada", bank, cash, false)).post("/api/v1/money/tx").then().statusCode(201);
        as(me).body(tx(d, "TRANSFER", "100", "Traspaso", "Mismas", bank, bank, false)).post("/api/v1/money/tx").then().statusCode(400);
        as(me).get("/api/v1/money/summary?month=" + month).then().statusCode(200)
                .body("income", n(1500.0)).body("expense", n(460.25)).body("balance", n(1039.75))
                .body("fixedExpense", n(400.0)).body("variableExpense", n(60.25)).body("available", n(2090.25)).body("byCategory", hasSize(2));
        // La transferencia mueve dinero entre cuentas sin tocar ingresos ni gastos: banco 1000+1500-400-60,25-100 = 1939,75; efectivo 50,5+100 = 150,5
        as(me).get("/api/v1/money/accounts").then().body("find { it.name == 'Banco' }.balance", n(1939.75)).body("find { it.name == 'Efectivo' }.balance", n(150.5));
        // Presupuestos y copia al mes siguiente sin pisar lo existente
        as(me).body("{\"month\":\"" + month + "\",\"category\":\"Alimentación\",\"amount\":200}").put("/api/v1/money/budgets").then().statusCode(200).body("budgets[0].spent", n(60.25));
        String next = YearMonth.now().plusMonths(1).toString();
        as(me).body("{\"from\":\"" + month + "\",\"to\":\"" + next + "\"}").post("/api/v1/money/budgets/copy").then().body("budgets", hasSize(1));
        as(me).body("{\"from\":\"" + month + "\",\"to\":\"" + next + "\"}").post("/api/v1/money/budgets/copy").then().body("budgets", hasSize(1));
        // Editar, duplicar y borrar actualizan el resumen
        as(me).body(tx(d, "EXPENSE", "10", "Alimentación", "Súper", bank, null, false)).put("/api/v1/money/tx/" + food).then().statusCode(200).body("amount", n(10.0));
        as(me).post("/api/v1/money/tx/" + food + "/duplicate").then().statusCode(201);
        as(me).get("/api/v1/money/summary?month=" + month).then().body("expense", n(420.0));
        as(me).delete("/api/v1/money/tx/" + food).then().statusCode(204);
        as(me).get("/api/v1/money/series?month=" + month + "&months=3").then().statusCode(200).body("months", hasSize(3));
        as(me).get("/api/v1/money/export").then().statusCode(200);
        // Otra persona no ve ni toca nada
        UUID other = UUID.randomUUID();
        as(other).get("/api/v1/money/tx?month=" + month).then().body("$", empty());
        as(other).delete("/api/v1/money/tx/" + food).then().statusCode(404);
        as(other).body(tx(d, "EXPENSE", "5", "Otros", "Ajeno", bank, null, false)).post("/api/v1/money/tx").then().statusCode(404);
        as(other).get("/api/v1/money/summary?month=" + month).then().body("expense", n(0.0));
    }

    @Test
    void recurringPaymentsCreateOneRealExpenseAndAdvance() {
        UUID me = UUID.randomUUID();
        LocalDate due = LocalDate.now().plusDays(3);
        String id = as(me).body("{\"title\":\"Gimnasio\",\"kind\":\"EXPENSE\",\"amount\":30,\"category\":\"Deporte\",\"period\":\"MONTHLY\",\"nextDate\":\"" + due + "\"}")
                .post("/api/v1/money/recurring").then().statusCode(201).body("monthlyEquivalent", n(30.0)).extract().path("id");
        as(me).get("/api/v1/money/summary").then().body("upcoming", hasSize(1)).body("expense", n(0.0)); // previsto no es gasto
        as(me).post("/api/v1/money/recurring/" + id + "/pay").then().statusCode(200).body("nextDate", equalTo(due.plusMonths(1).toString()));
        as(me).get("/api/v1/money/tx?from=" + due + "&to=" + due).then().body("$", hasSize(1)).body("[0].fixed", equalTo(true));
        as(UUID.randomUUID()).post("/api/v1/money/recurring/" + id + "/pay").then().statusCode(404);
        // un pago anual se reparte en 12 para el coste mensual equivalente
        as(me).body("{\"title\":\"Seguro\",\"kind\":\"EXPENSE\",\"amount\":120,\"category\":\"Facturas\",\"period\":\"YEARLY\",\"nextDate\":\"" + due + "\"}")
                .post("/api/v1/money/recurring").then().body("monthlyEquivalent", n(10.0));
    }

    @Test
    void savingsGoalsTrackContributionsWithoutCountingAsExpenses() {
        UUID me = UUID.randomUUID();
        String g = as(me).body("{\"name\":\"Viaje\",\"target\":500}").post("/api/v1/money/goals").then().statusCode(201).extract().path("id");
        as(me).body("{\"amount\":125}").post("/api/v1/money/goals/" + g + "/contribute").then().statusCode(200).body("percent", equalTo(25)).body("remaining", n(375.0));
        as(me).body("{\"amount\":-200}").post("/api/v1/money/goals/" + g + "/contribute").then().statusCode(400);
        as(me).get("/api/v1/money/summary").then().body("expense", n(0.0)).body("savedInGoals", n(125.0));
        as(UUID.randomUUID()).body("{\"amount\":5}").post("/api/v1/money/goals/" + g + "/contribute").then().statusCode(404);
    }

    @Test
    void separateMoneyIsMarkedAndCanGoBack() {
        var me = given().header("X-Dev-User", java.util.UUID.randomUUID().toString()).contentType(io.restassured.http.ContentType.JSON);
        given().spec(me).body("{\"name\":\"Banco\",\"openingBalance\":1000}").post("/api/v1/money/accounts").then().statusCode(201).body("separate", org.hamcrest.Matchers.equalTo(false));
        String id = given().spec(me).body("{\"name\":\"Ahorro\",\"openingBalance\":300,\"separate\":true}").post("/api/v1/money/accounts").then().statusCode(201).extract().path("id");
        given().spec(me).get("/api/v1/money/accounts").then().body("find { it.name == 'Ahorro' }.separate", org.hamcrest.Matchers.equalTo(true));
        given().spec(me).body("{\"name\":\"Ahorro\",\"openingBalance\":300,\"separate\":false}").put("/api/v1/money/accounts/" + id).then().statusCode(200).body("separate", org.hamcrest.Matchers.equalTo(false));
    }
}
