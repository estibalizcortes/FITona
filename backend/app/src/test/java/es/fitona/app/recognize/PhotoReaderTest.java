package es.fitona.app.recognize;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class PhotoReaderTest {

    private static final ObjectMapper M = new ObjectMapper();
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 20);

    private static PhotoReader.Reading parse(PhotoKind k, String json) throws Exception {
        return PhotoReader.parse(M, k, json, TODAY);
    }

    @Test
    void keepsWhatFitsAndDropsWhatDoesNot() throws Exception {
        PhotoReader.Reading r = parse(PhotoKind.SPORT, """
                {"unreadable":false,"items":[{"date":"2026-12-19","type":"RUN","label":null,"seconds":3012,"distanceKm":10.024,"avgHr":999,"maxHr":"181","kcal":640.4,"elevationM":0,"doubtful":["kcal","avgHr"]}]}""");
        Map<String, Object> f = r.items().getFirst().fields();
        assertEquals(new BigDecimal("10.02"), f.get("distanceKm"));
        assertEquals(new BigDecimal("640"), f.get("kcal"));
        assertEquals(new BigDecimal("0"), f.get("elevationM"));
        assertNull(f.get("avgHr"), "fuera de rango: desconocido, nunca recortado");
        assertNull(f.get("maxHr"), "un texto no es una medida");
        assertEquals(List.of("kcal"), r.items().getFirst().doubtful());
    }

    @Test
    void rejectsImpossibleDatesTimesAndCategories() throws Exception {
        PhotoReader.Reading r = parse(PhotoKind.MONEY, """
                {"items":[{"kind":"GIFT","date":"2027-02-01","amount":-5,"title":"Súper","category":"Cripto"},{"kind":null,"date":"2026-02-30","amount":null,"title":" ","category":null}]}""");
        assertEquals(1, r.items().size(), "un elemento sin nada legible no se propone");
        Map<String, Object> f = r.items().getFirst().fields();
        for (String k : List.of("kind", "date", "amount", "category")) assertNull(f.get(k), k);
        PhotoReader.Reading m = parse(PhotoKind.MEDICINE, "{\"items\":[{\"name\":\"Ibuprofeno 400 mg\",\"dose\":null,\"frequency\":null,\"times\":\"21:00, cada 8 h, 08:00\",\"quote\":null}]}");
        assertEquals("08:00,21:00", m.items().getFirst().fields().get("times"));
        assertNull(m.items().getFirst().fields().get("dose"));
    }

    @Test
    void nothingReadableIsUnreadable() throws Exception {
        assertTrue(parse(PhotoKind.HEALTH, "").unreadable());
        assertTrue(parse(PhotoKind.HEALTH, "{\"items\":[]}").unreadable());
    }

    @Test
    void theRequestCarriesEveryImageAndEveryField() throws Exception {
        for (PhotoKind k : PhotoKind.values()) {
            JsonNode n = M.readTree(PhotoReader.requestJson(M, k, List.of(new PhotoReader.Image(new byte[] {1}, "image/jpeg"), new PhotoReader.Image(new byte[] {2}, "image/png")), TODAY));
            assertEquals(3, n.at("/contents/0/parts").size());
            assertEquals(k.fields.size() + 1, n.at("/generationConfig/responseSchema/properties/items/items/properties").size());
            assertTrue(n.at("/systemInstruction/parts/0/text").asText().contains("2026-12-20"));
        }
    }
}
