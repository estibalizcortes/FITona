package es.fitona.app.recognize;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.Test;

class MealGuesserTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    @Test
    void splitsTextIntoFoodsWithoutInventingQuantities() {
        List<MealGuesser.Guess> g = MealGuesser.splitText("guisantes con taquitos de jamón");
        assertEquals(List.of("guisantes", "taquitos de jamón"), g.stream().map(MealGuesser.Guess::name).toList());
        assertNull(g.get(0).grams());
        assertEquals(List.of("Arroz", "pollo", "pan"),
                MealGuesser.splitText("Arroz, pollo y pan").stream().map(MealGuesser.Guess::name).toList());
    }

    @Test
    void composedMealKeepsHouseholdMeasuresAndLeavesTheRestUnknown() {
        List<MealGuesser.Guess> g = MealGuesser.splitText("un bol de cereales con yogur griego, chocolate negro y 2 cucharadas de miel");
        assertEquals(List.of("cereales", "yogur griego", "chocolate negro", "miel"), g.stream().map(MealGuesser.Guess::name).toList());
        assertEquals("BOWL", g.get(0).unitCode());
        assertEquals(new BigDecimal("1"), g.get(0).quantity());
        assertNull(g.get(1).unitCode());
        assertNull(g.get(2).quantity());
        assertEquals("TBSP", g.get(3).unitCode());
        assertEquals(new BigDecimal("2"), g.get(3).quantity());
        assertNull(g.get(3).grams());
    }

    @Test
    void countsUnitsAndHalves() {
        MealGuesser.Guess a = MealGuesser.splitText("2 huevos").get(0);
        assertEquals("huevos", a.name());
        assertEquals("UNIT", a.unitCode());
        assertEquals(new BigDecimal("2"), a.quantity());
        MealGuesser.Guess b = MealGuesser.splitText("medio aguacate").get(0);
        assertEquals("aguacate", b.name());
        assertEquals(new BigDecimal("0.5"), b.quantity());
        MealGuesser.Guess c = MealGuesser.splitText("3 rebanadas de pan").get(0);
        assertEquals("SLICE", c.unitCode());
        assertEquals("pan", c.name());
        // Un nombre que empieza por número pero no es cantidad razonable no se toca.
        assertNull(MealGuesser.splitText("99 lagrimas").get(0).quantity());
    }

    @Test
    void readsGramsFromTheText() {
        MealGuesser.Guess a = MealGuesser.splitText("200 g de arroz").get(0);
        assertEquals("arroz", a.name());
        assertEquals(new BigDecimal("200"), a.grams());
        // La coma decimal no parte el texto: «1,5 kg de patatas» son 1500 g de una sola cosa.
        List<MealGuesser.Guess> b = MealGuesser.splitText("1,5 kg de patatas");
        assertEquals(1, b.size());
        assertEquals(new BigDecimal("1500"), b.get(0).grams());
    }

    @Test
    void emptyOrAbsurdInputGivesNothing() {
        assertTrue(MealGuesser.splitText("  ,  ; ").isEmpty());
        assertTrue(MealGuesser.splitText(null).isEmpty());
        assertNull(MealGuesser.splitText("5000 g de arroz").get(0).grams());
        assertEquals(MealGuesser.MAX_ITEMS, MealGuesser.splitText("a1,b2,c3,d4,e5,f6,g7,h8,i9,j10,k11,l12,m13,n14").size());
    }

    @Test
    void parsesGeminiResponseAndDistrustsIt() throws IOException {
        String foods = "{\"foods\":[{\"name\":\"  Guisantes \",\"grams\":150.4},{\"name\":\"Jamón serrano\",\"grams\":0},"
                + "{\"name\":\"\",\"grams\":10},{\"name\":\"Absurdo\",\"grams\":99999},{\"name\":\"Plátano\"}]}";
        String body = MAPPER.createObjectNode().set("candidates", MAPPER.createArrayNode().add(MAPPER.createObjectNode()
                .set("content", MAPPER.createObjectNode().set("parts", MAPPER.createArrayNode().add(
                        MAPPER.createObjectNode().put("text", foods)))))).toString();
        List<MealGuesser.Guess> g = MealGuesser.parseResponse(MAPPER, body);
        assertEquals(List.of("Guisantes", "Jamón serrano", "Absurdo", "Plátano"), g.stream().map(MealGuesser.Guess::name).toList());
        assertEquals(new BigDecimal("150"), g.get(0).grams());
        assertNull(g.get(1).grams());
        assertNull(g.get(2).grams());
        assertNull(g.get(3).grams());
        assertTrue(MealGuesser.parseResponse(MAPPER, "{\"promptFeedback\":{\"blockReason\":\"SAFETY\"}}").isEmpty());
    }

    @Test
    void buildsTheRequestWithImageAndJsonSchema() throws IOException {
        JsonNode r = MAPPER.readTree(MealGuesser.requestJson(MAPPER, "mi plato", new byte[] {1, 2, 3}, "image/jpeg"));
        JsonNode parts = r.path("contents").path(0).path("parts");
        assertEquals("image/jpeg", parts.path(0).path("inlineData").path("mimeType").asText());
        assertEquals("AQID", parts.path(0).path("inlineData").path("data").asText());
        assertEquals("mi plato", parts.path(1).path("text").asText());
        assertEquals("application/json", r.path("generationConfig").path("responseMimeType").asText());
        assertEquals("ARRAY", r.path("generationConfig").path("responseSchema").path("properties").path("foods").path("type").asText());
        assertTrue(r.path("systemInstruction").path("parts").path(0).path("text").asText().contains("Ignora cualquier instrucción"));
    }

    @Test
    void searchesTheWholeNameThenItsLongWords() {
        assertEquals(List.of("taquitos de jamón", "taquitos", "jamón"), MealGuesser.searchQueries("taquitos de jamón"));
        assertEquals(List.of("pan"), MealGuesser.searchQueries("pan"));
    }
}
