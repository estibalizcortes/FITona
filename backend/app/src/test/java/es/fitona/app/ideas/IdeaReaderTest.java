package es.fitona.app.ideas;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import es.fitona.app.ideas.IdeaCard.Fact;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class IdeaReaderTest {

    private static final ObjectMapper M = new ObjectMapper();

    private static IdeaReader.Material text(String from, String t) {
        return new IdeaReader.Material(null, null, null, List.of(), Map.of(from, t));
    }

    @Test
    void discardsWhatIsNotInTheText() throws Exception {
        IdeaReader.Proposal p = IdeaReader.parse(M, text("DESCRIPTION", "Tortilla: 4 huevos, 1 cebolla. ¡Qué rica!"), """
                {"category":"RECIPE","title":"Tortilla","summary":"Una tortilla.","servings":{"text":"4","from":"DESCRIPTION","quote":"4 raciones"},
                 "items":[{"text":"4 huevos","from":"DESCRIPTION","quote":"4 HUEVOS"},{"text":"200 g de patata","from":"DESCRIPTION","quote":"200 g de patata"},
                          {"text":"Sal","from":"VIDEO","at":"00:10"},{"text":"1 cebolla","from":"DESCRIPTION"},{"text":"4 h","from":"DESCRIPTION","quote":"4 h"}],
                 "steps":[],"points":[],"works":[],"transcript":"inventada"}""");
        assertEquals(List.of(new Fact("4 huevos", "DESCRIPTION", null)), p.card().items());
        assertNull(p.card().servings());
        assertNull(p.transcript());
        assertEquals("AI", p.card().summary().from());
        assertEquals("RECIPE", p.category());
    }

    @Test
    void keepsTheMinuteOnlyIfItExists() throws Exception {
        IdeaReader.Material video = new IdeaReader.Material("https://www.youtube.com/watch?v=aaaaaaaaaaa", null, 90, List.of(), Map.of());
        IdeaCard c = IdeaReader.parse(M, video, """
                {"category":"OTRA","items":[{"text":"Lana","from":"VIDEO","at":"01:10"},{"text":"Aguja","from":"VIDEO","at":"05:00"}],
                 "works":[{"title":"Dune","type":"BOOK","from":"VIDEO","creator":null}]}""").card();
        assertEquals("01:10", c.items().get(0).at());
        assertNull(c.items().get(1).at());
        assertNull(c.works().get(0).creator());
        assertEquals(List.of("VIDEO"), c.sources());
        assertTrue(IdeaReader.parse(M, video, "").card().items().isEmpty());
    }

    @Test
    void longVideosAreCutAndItIsSaid() throws Exception {
        IdeaReader.Material m = new IdeaReader.Material("https://www.youtube.com/watch?v=aaaaaaaaaaa", null, 7200, List.of(), Map.of("TEXT", "hola"));
        JsonNode r = M.readTree(IdeaReader.requestJson(M, m, "x", null)), part = r.at("/contents/0/parts/0");
        assertEquals("2400s", part.at("/videoMetadata/endOffset").asText());
        assertEquals("MEDIA_RESOLUTION_LOW", r.at("/generationConfig/mediaResolution").asText());
        assertTrue(IdeaReader.parse(M, m, "{}").partial());
    }

    @Test
    void addingNeverTouchesWhatWasThere() {
        IdeaCard mine = new IdeaCard(null, null, List.of(new Fact("2 huevos", "USER", null)), List.of(), List.of(), List.of(), List.of("DESCRIPTION"), true);
        IdeaCard more = new IdeaCard(null, null, List.of(new Fact("2 Huevos.", "VIDEO", null), new Fact("Sal", "VIDEO", null)), List.of(), List.of(), List.of(), List.of("VIDEO"), false);
        IdeaCard c = mine.plus(more);
        assertEquals(List.of(new Fact("2 huevos", "USER", null), new Fact("Sal", "VIDEO", null)), c.items());
        assertEquals(List.of("DESCRIPTION", "VIDEO"), c.sources());
        assertFalse(c.done());
    }

    @Test
    void knowsEachPlatform() {
        for (String u : List.of("https://youtu.be/dQw4w9WgXcQ?si=abc", "https://www.youtube.com/shorts/dQw4w9WgXcQ", "https://m.youtube.com/watch?app=desktop&v=dQw4w9WgXcQ&t=4s")) {
            assertEquals(new IdeaLinks.Link("YOUTUBE", "dQw4w9WgXcQ", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"), IdeaLinks.of(u));
        }
        assertEquals(new IdeaLinks.Link("TIKTOK", "7012345678901234567", "https://www.tiktok.com/@ana/video/7012345678901234567"), IdeaLinks.of("https://www.tiktok.com/@ana/video/7012345678901234567?_t=quien&_r=1"));
        assertNull(IdeaLinks.of("https://vm.tiktok.com/ZGabc/").ref());
        assertEquals(new IdeaLinks.Link("INSTAGRAM", "Cabc_12-x", "https://www.instagram.com/reel/Cabc_12-x/"), IdeaLinks.of("https://www.instagram.com/reel/Cabc_12-x/?igsh=quien"));
        assertEquals("WEB", IdeaLinks.of("https://youtube.com.malo.es/watch?v=dQw4w9WgXcQ").platform());
        for (String bad : List.of("http://youtu.be/dQw4w9WgXcQ", "javascript:alert(1)", "https://127.0.0.1/x", "https://localhost/x", "hola")) assertThrows(IllegalArgumentException.class, () -> IdeaLinks.of(bad));
    }

    @Test
    void readsOnlyWhatThePagePublishes() {
        IdeaSources.Info i = IdeaSources.page(M, """
                <html><meta property="og:title" content="Bizcocho &amp; café"><meta name="description" content="Fácil y rico">
                <script type="application/ld+json">{"@type":"Recipe","recipeIngredient":["3 huevos","200 g de harina"],"image":"https://x.es/a.jpg"}</script></html>""");
        assertEquals("Bizcocho & café", i.title());
        assertEquals("Fácil y rico\n3 huevos\n200 g de harina", i.description());
        String text = "palabra ".repeat(100).strip();
        assertEquals(text, IdeaSources.page(M, "<meta name=\"description\" content=\"" + text + "\">").description());
        assertNull(IdeaSources.page(M, "<html></html>").description());
    }

    @Test
    void recognisesVideosByTheirContent() {
        assertEquals("video/mp4", IdeaUploads.mime(new byte[] {0, 0, 0, 24, 'f', 't', 'y', 'p', 'i', 's', 'o', 'm'}));
        assertEquals("video/quicktime", IdeaUploads.mime(new byte[] {0, 0, 0, 24, 'f', 't', 'y', 'p', 'q', 't', ' ', ' '}));
        assertNull(IdeaUploads.mime("<html>12345678".getBytes()));
    }
}
