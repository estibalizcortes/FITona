package es.fitona.app.wishes;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.junit.QuarkusTestProfile;
import io.quarkus.test.junit.TestProfile;
import io.restassured.http.ContentType;
import io.restassured.specification.RequestSpecification;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Alternative;
import jakarta.inject.Inject;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.Test;

/** Con una tienda y un servicio de avisos de mentira: nada sale a Internet. */
@QuarkusTest
@TestProfile(WishResourceTest.Fakes.class)
class WishResourceTest {

    static final Map<String, String> PAGES = new ConcurrentHashMap<>();
    static final List<String> SENT = new CopyOnWriteArrayList<>();
    static volatile PushClient.Result result = PushClient.Result.SENT;
    private static final String P256DH = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";

    public static class Fakes implements QuarkusTestProfile {
        @Override
        public Set<Class<?>> getEnabledAlternatives() {
            return Set.of(FakeShop.class, FakePush.class);
        }
    }

    @Alternative
    @ApplicationScoped
    public static class FakeShop extends ShopClient {
        @Override
        public String fetch(String url) throws ShopException {
            String html = PAGES.get(url);
            if (html == null) throw new ShopException("BLOCKED");
            return html;
        }
    }

    @Alternative
    @ApplicationScoped
    public static class FakePush extends PushClient {
        @Override
        public String publicKey() {
            return "clave";
        }

        @Override
        public Result send(String endpoint, String p256dh, String auth, String json) {
            SENT.add(endpoint + " " + json);
            return result;
        }
    }

    @Inject
    Db db;

    private static RequestSpecification as(UUID u) {
        return given().header("X-Dev-User", u.toString()).contentType(ContentType.JSON);
    }

    private static String page(String price, boolean stock) {
        return "<script type=\"application/ld+json\">{\"@type\":\"Product\",\"name\":\"Zapatillas\",\"hasVariant\":[{\"size\":\"43\",\"offers\":{\"price\":\"" + price
                + "\",\"priceCurrency\":\"EUR\",\"availability\":\"https://schema.org/" + (stock ? "InStock" : "OutOfStock") + "\"}}]}</script>";
    }

    private static String create(UUID me, String url) {
        return as(me).body("{\"title\":\"Zapatillas\",\"url\":\"" + url + "\",\"variant\":\"43\",\"target\":89}").post("/api/v1/wishes").then().statusCode(201).extract().path("id");
    }

    /** Como si hubieran pasado dos días desde la última revisión, y revisa. */
    private void twoDaysLater(String id) {
        db.update("UPDATE WISHES SET LAST_CHECK_AT = ? WHERE ID = ?", ps -> {
            ps.setTimestamp(1, Timestamp.from(Instant.now().minusSeconds(48 * 3600)));
            ps.setBytes(2, Ids.toRaw(UUID.fromString(id)));
        });
        given().post("/api/v1/jobs/wishes").then().statusCode(204);
    }

    private static long sentTo(String endpoint) {
        return SENT.stream().filter(s -> s.startsWith(endpoint + " ")).count();
    }

    @Test
    void warnsOnceWhenItReachesTheTargetAndAgainAfterGoingUp() {
        UUID me = UUID.randomUUID();
        String url = "https://tienda.es/" + me, device = "https://web.push.apple.com/" + me;
        as(me).body("{\"endpoint\":\"" + device + "\",\"p256dh\":\"" + P256DH + "\",\"auth\":\"BTBZMqHH6r4Tts7J_aSIgg\"}").post("/api/v1/wishes/push").then().statusCode(204);
        assertEquals(1, sentTo(device));
        PAGES.put(url, page("120.00", true));
        String id = create(me, url);
        given().post("/api/v1/jobs/wishes").then().statusCode(204);
        as(me).get("/api/v1/wishes").then().body("[0].status", equalTo("OK")).body("[0].inStock", equalTo(true)).body("[0].prices", hasSize(1)).body("[0].prices[0].price", equalTo(120));
        // Aún no han pasado dos días: no vuelve a la tienda.
        PAGES.put(url, page("89.00", true));
        given().post("/api/v1/jobs/wishes").then().statusCode(204);
        assertEquals(1, sentTo(device));
        twoDaysLater(id);
        assertEquals(2, sentTo(device));
        assertTrue(SENT.getLast().contains("Ha llegado a tu precio") && SENT.getLast().contains("43"));
        twoDaysLater(id);
        assertEquals(2, sentTo(device));
        PAGES.put(url, page("110.00", true));
        twoDaysLater(id);
        PAGES.put(url, page("80.00", true));
        twoDaysLater(id);
        assertEquals(3, sentTo(device));
    }

    @Test
    void soldOutDoesNotWarnUntilItIsBackAndABlockedShopKeepsTheHistory() {
        UUID me = UUID.randomUUID();
        String url = "https://tienda.es/" + me, device = "https://web.push.apple.com/" + me;
        as(me).body("{\"endpoint\":\"" + device + "\",\"p256dh\":\"" + P256DH + "\",\"auth\":\"BTBZMqHH6r4Tts7J_aSIgg\"}").post("/api/v1/wishes/push").then().statusCode(204);
        PAGES.put(url, page("100.00", false));
        String id = create(me, url);
        twoDaysLater(id);
        assertEquals(1, sentTo(device));
        PAGES.put(url, page("100.00", true));
        twoDaysLater(id);
        assertEquals(2, sentTo(device));
        assertTrue(SENT.getLast().contains("vuelve a estar disponible"));
        PAGES.remove(url);
        twoDaysLater(id);
        as(me).get("/api/v1/wishes").then().body("[0].status", equalTo("BLOCKED")).body("[0].prices", hasSize(1));
        // El móvil ya no existe: se olvida.
        result = PushClient.Result.GONE;
        try {
            PAGES.put(url, page("50.00", true));
            twoDaysLater(id);
            twoDaysLater(id);
        } finally {
            result = PushClient.Result.SENT;
        }
        assertEquals(3, sentTo(device));
    }

    @Test
    void readProposesWithoutSavingAndManualPriceReplacesTheDay() {
        UUID me = UUID.randomUUID();
        PAGES.put("https://tienda.es/leer", page("99.95", true));
        as(me).body("{\"url\":\"https://tienda.es/leer\",\"variant\":\"43\"}").post("/api/v1/wishes/read").then().statusCode(200).body("title", equalTo("Zapatillas")).body("price", equalTo(99.95f));
        as(me).body("{\"url\":\"https://otra.es/x\"}").post("/api/v1/wishes/read").then().statusCode(200).body("status", equalTo("BLOCKED")).body("price", nullValue());
        as(me).get("/api/v1/wishes").then().body("$", hasSize(0));
        String id = as(me).body("{\"title\":\"Tabla\",\"target\":125,\"price\":138}").post("/api/v1/wishes").then().statusCode(201).extract().path("id");
        as(me).body("{\"price\":130}").post("/api/v1/wishes/" + id + "/prices").then().statusCode(204);
        as(me).get("/api/v1/wishes").then().body("[0].prices", hasSize(1)).body("[0].prices[0].price", equalTo(130)).body("[0].status", nullValue()).body("[0].url", nullValue()).body("[0].inStock", nullValue());
    }

    @Test
    void privateValidatedAndLimited() {
        UUID me = UUID.randomUUID(), other = UUID.randomUUID();
        String id = create(me, "https://tienda.es/privado");
        String body = "{\"title\":\"X\",\"target\":1}";
        as(other).get("/api/v1/wishes").then().body("$", hasSize(0));
        as(other).body(body).put("/api/v1/wishes/" + id).then().statusCode(404);
        as(other).body("{\"price\":1}").post("/api/v1/wishes/" + id + "/prices").then().statusCode(404);
        as(other).delete("/api/v1/wishes/" + id).then().statusCode(404);
        given().get("/api/v1/wishes").then().statusCode(401);
        for (String bad : List.of("{\"title\":\"\",\"target\":1}", "{\"title\":\"X\",\"target\":0}", "{\"title\":\"X\"}", "{\"title\":\"X\",\"target\":1,\"url\":\"https://169.254.169.254/\"}",
                "{\"title\":\"X\",\"target\":1,\"url\":\"javascript:alert(1)\"}")) {
            as(me).body(bad).post("/api/v1/wishes").then().statusCode(400);
        }
        as(me).body("{\"title\":\"X\",\"target\":1,\"url\":\"https://www.dia.es/leche\"}").post("/api/v1/wishes").then().statusCode(400).body("detail", containsString("supermercados"));
        as(me).body("{\"endpoint\":\"https://interno.local/x\",\"p256dh\":\"" + P256DH + "\",\"auth\":\"BTBZMqHH6r4Tts7J_aSIgg\"}").post("/api/v1/wishes/push").then().statusCode(400);
        for (int i = 0; i < 29; i++) as(me).body(body).post("/api/v1/wishes").then().statusCode(201);
        as(me).body(body).post("/api/v1/wishes").then().statusCode(409);
        as(me).body(body).put("/api/v1/wishes/" + id).then().statusCode(204);
        as(me).delete("/api/v1/wishes/" + id).then().statusCode(204);
    }
}
