package es.fitona.app;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;

import io.quarkus.test.junit.QuarkusTest;
import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Lista de la compra: alta sin duplicados, aislamiento, borrado con la cuenta y cambios según lo que la persona come. */
@QuarkusTest
class ShoppingTest {

    private static RequestSpecification as(UUID u) {
        return given().header("X-Dev-User", u.toString()).contentType(ContentType.JSON);
    }

    private static int variant(UUID u, String name) {
        return as(u).queryParam("q", name).queryParam("limit", 50).get("/api/v1/foods").jsonPath().getInt("find { it.name == '" + name + "' }.variantId");
    }

    private static void eat(UUID u, int daysAgo, String name, int grams) {
        as(u).body("{\"id\":\"" + UUID.randomUUID() + "\",\"date\":\"" + LocalDate.now().minusDays(daysAgo) + "\",\"mealSlot\":\"LUNCH\",\"items\":[{\"variantId\":" + variant(u, name)
                + ",\"quantity\":" + grams + ",\"unitCode\":\"G\"}]}").post("/api/v1/diary/entries").then().statusCode(201);
    }

    @Test
    void theListIsPrivateIdempotentAndDisappearsWithTheAccount() {
        UUID me = UUID.randomUUID();
        as(me).get("/api/v1/shopping").then().statusCode(200).body("items", empty()).body("usual", empty());
        as(me).body("{\"name\":\"  \"}").post("/api/v1/shopping/items").then().statusCode(400);
        as(me).body("{\"foodId\":999999999}").post("/api/v1/shopping/items").then().statusCode(404);
        as(me).body("{\"name\":\"Papel zzhigiénico\"}").post("/api/v1/shopping/items").then().statusCode(201).body("[0].category", equalTo("Otros"));
        String id = as(me).body("{\"name\":\"arroz\"}").post("/api/v1/shopping/items").then().statusCode(201).body("$", hasSize(2)).body("[0].category", equalTo("Arroz y cereales")).extract().path("[0].id");
        as(me).body("{\"name\":\"Arroz\"}").post("/api/v1/shopping/items").then().statusCode(201).body("$", hasSize(2));
        UUID other = UUID.randomUUID();
        as(other).get("/api/v1/shopping").then().body("items", empty());
        as(other).body("{\"checked\":true}").put("/api/v1/shopping/items/" + id).then().statusCode(404);
        as(other).delete("/api/v1/shopping/items/" + id).then().statusCode(404);
        as(me).body("{\"checked\":true}").put("/api/v1/shopping/items/" + id).then().statusCode(200).body("[0].checked", equalTo(true));
        as(me).delete("/api/v1/shopping/checked").then().statusCode(200).body("$", hasSize(1));
        as(me).get("/api/v1/me/export").then().body("shoppingList", hasSize(1));
        as(me).delete("/api/v1/me").then().statusCode(204);
        as(me).get("/api/v1/shopping").then().body("items", empty());
    }

    @Test
    void whiteRiceBecomesBrownOnlyWhenFibreIsLow() {
        UUID me = UUID.randomUUID();
        eat(me, 1, "Arroz blanco (cocido)", 200);
        eat(me, 2, "Arroz blanco (cocido)", 200);
        as(me).get("/api/v1/shopping").then().body("usual[0].name", equalTo("Arroz blanco")).body("usual[0].days", equalTo(2)).body("usual[0].swap", nullValue());
        eat(me, 3, "Arroz blanco (crudo)", 80); // crudo y cocido son el mismo producto
        as(me).get("/api/v1/shopping").then().body("usual", hasSize(1)).body("usual[0].days", equalTo(3)).body("usual[0].category", equalTo("Arroz y cereales"))
                .body("usual[0].swap.name", equalTo("Arroz integral")).body("usual[0].swap.reason", containsString("fibra"));
        for (int d = 1; d <= 3; d++) eat(me, d, "Lentejas cocidas", 400); // ya come fibra de sobra
        as(me).get("/api/v1/shopping").then().body("usual.find { it.name == 'Arroz blanco' }.swap", nullValue())
                .body("usual.find { it.name == 'Lentejas cocidas' }.swap.name", equalTo("Garbanzos cocidos"));
    }

    @Test
    void brownRiceMayAlternateWithWhiteWhenFibreIsFineAndOldDaysDoNotCount() {
        UUID me = UUID.randomUUID();
        for (int d = 1; d <= 3; d++) {
            eat(me, d, "Arroz integral (cocido)", 200);
            eat(me, d, "Aceite de oliva virgen extra", 60); // energía sin fibra: la media queda baja
            eat(me, 40 + d, "Mantequilla", 20);
        }
        as(me).get("/api/v1/shopping").then().body("usual.name", not(hasItem("Mantequilla"))).body("loggedDays", equalTo(3)).body("usual.find { it.name == 'Arroz integral' }.swap", nullValue());
        for (int d = 1; d <= 3; d++) eat(me, d, "Garbanzos cocidos", 300);
        as(me).get("/api/v1/shopping").then().body("usual.find { it.name == 'Arroz integral' }.swap.name", equalTo("Arroz blanco"));
    }

    @Test
    void aFamilyBuysTheSameListAndLeavingGivesBackEachOnesOwn() {
        UUID ana = UUID.randomUUID(), mum = UUID.randomUUID(), stranger = UUID.randomUUID();
        as(ana).body("{\"name\":\"Ana\"}").put("/api/v1/auth/name").then().statusCode(200).body("name", equalTo("Ana"));
        as(mum).body("{\"name\":\"Mamá\"}").put("/api/v1/auth/name").then().statusCode(200);
        as(mum).body("{\"name\":\"Cosas de mamá\"}").post("/api/v1/shopping/items").then().statusCode(201);
        as(ana).body("{\"names\":[\"Mermelada de melocotón\",\"Pan\",\"pan\"]}").post("/api/v1/shopping/items/batch").then().statusCode(201).body("$", hasSize(2));
        String code = as(ana).post("/api/v1/shopping/share").then().statusCode(200).extract().path("code");
        as(ana).body("{\"code\":\"" + code + "\"}").post("/api/v1/shopping/share/join").then().statusCode(400);
        as(stranger).body("{\"code\":\"AAAA-AAAA\"}").post("/api/v1/shopping/share/join").then().statusCode(400);
        as(mum).body("{\"code\":\"" + code.toLowerCase() + " \"}").post("/api/v1/shopping/share/join").then().statusCode(200).body("members", equalTo(java.util.List.of("Ana"))).body("owner", equalTo(false));
        String jam = as(mum).get("/api/v1/shopping/items").then().body("$", hasSize(2)).body("[0].addedBy", equalTo("Ana")).extract().path("find { it.name.startsWith('Mermelada') }.id");
        as(mum).body("{\"checked\":true,\"price\":2.35}").put("/api/v1/shopping/items/" + jam).then().statusCode(200);
        as(ana).get("/api/v1/shopping/items").then().body("find { it.checked }.checkedBy", equalTo("Mamá")).body("find { it.checked }.price", equalTo(2.35f));
        as(stranger).body("{\"checked\":false}").put("/api/v1/shopping/items/" + jam).then().statusCode(404);
        as(mum).post("/api/v1/shopping/share").then().statusCode(409);
        as(mum).delete("/api/v1/shopping/share").then().statusCode(200).body("owner", equalTo(true)).body("members", empty());
        as(mum).get("/api/v1/shopping/items").then().body("name", equalTo(java.util.List.of("Cosas de mamá")));
        // quien la creó corta el acceso a todos, y el código deja de servir
        as(mum).body("{\"code\":\"" + code + "\"}").post("/api/v1/shopping/share/join").then().statusCode(200);
        as(ana).delete("/api/v1/shopping/share").then().statusCode(200).body("members", empty());
        as(mum).get("/api/v1/shopping/items").then().body("$", hasSize(1));
        as(mum).body("{\"code\":\"" + code + "\"}").post("/api/v1/shopping/share/join").then().statusCode(400);
    }

    @Test
    void theSharedListOutlivesItsCreatorsAccountButNotItsLastMember() {
        UUID ana = UUID.randomUUID(), mum = UUID.randomUUID();
        as(ana).body("{\"name\":\"Leche\"}").post("/api/v1/shopping/items").then().statusCode(201);
        String code = as(ana).post("/api/v1/shopping/share").then().extract().path("code");
        as(mum).body("{\"code\":\"" + code + "\"}").post("/api/v1/shopping/share/join").then().statusCode(200);
        as(ana).delete("/api/v1/me").then().statusCode(204);
        as(mum).get("/api/v1/shopping/items").then().body("name", equalTo(java.util.List.of("Leche")));
        as(mum).delete("/api/v1/me").then().statusCode(204);
        as(mum).get("/api/v1/shopping/items").then().body("$", empty());
    }

    @Test
    void proteinIdeasOnlyWhenTheTargetIsFarAndAnyListedFoodCanBeSwapped() {
        UUID me = UUID.randomUUID();
        for (int d = 1; d <= 3; d++) eat(me, d, "Arroz blanco (cocido)", 400);
        as(me).get("/api/v1/shopping").then().body("ideas", nullValue()).body("swaps['Pan blanco'].name", equalTo("Pan integral"));
        as(me).body("{\"proteinG\":150}").put("/api/v1/nutrition/targets").then().statusCode(200);
        as(me).get("/api/v1/shopping").then().body("ideas.text", containsString("150 g")).body("ideas.foods.name", hasItem("Pechuga de pollo"));
        for (int d = 1; d <= 3; d++) eat(me, d, "Pechuga de pollo (cocinada)", 100);
        as(me).body("{\"proteinG\":20}").put("/api/v1/nutrition/targets").then().statusCode(200);
        as(me).get("/api/v1/shopping").then().body("ideas", nullValue());
    }
}
