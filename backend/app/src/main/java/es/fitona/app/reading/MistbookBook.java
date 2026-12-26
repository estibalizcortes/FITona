package es.fitona.app.reading;

import com.fasterxml.jackson.databind.JsonNode;
import es.fitona.app.infra.TextKeys;
import java.math.BigDecimal;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;

/** Un libro tal como lo exporta Mistbook, leído con cuidado: lo que falta o no se entiende queda en null, nunca en 0. */
public record MistbookBook(String sourceId, String isbn, String title, List<String> authors, String status, BigDecimal rating, String review, boolean spoilers,
                           String series, BigDecimal seriesNumber, Integer pages, List<String> genres, List<String> lists, String synopsis, Integer year, String publisher,
                           LocalDate started, LocalDate finished, Integer percent, Integer readSeconds) {

    /** Mistbook guarda el día como medianoche de aquí expresada en UTC. */
    private static final ZoneId ZONE = ZoneId.of("Europe/Madrid");

    public static MistbookBook of(JsonNode b) {
        String isbn = text(b, "isbn", 20);
        String review = text(b.path("review"), "text", 20_000);
        BigDecimal rating = number(b, "rating");
        int seconds = 0;
        for (JsonNode s : b.path("readingSessions")) seconds += Math.max(0, s.path("seconds").asInt(0));
        return new MistbookBook(text(b, "id", 200), isbn != null && isbn.matches("\\d{13}|\\d{9}[\\dX]") ? isbn : null, text(b, "title", 500), texts(b.path("authors")),
                switch (b.path("readingStatus").asText("")) {
                    case "read" -> "READ";
                    case "wantToRead" -> "WANT";
                    case "reading" -> "READING";
                    case "abandoned" -> "ABANDONED";
                    default -> null;
                },
                rating != null && rating.signum() > 0 && rating.compareTo(BigDecimal.valueOf(5)) <= 0 ? rating : null, review, review != null && b.path("review").path("hasSpoilers").asBoolean(false),
                text(b, "series", 300), number(b, "seriesNumber"), positive(b, "pages"),
                Stream.concat(texts(b.path("genres")).stream(), texts(b.path("subjects")).stream()).distinct().toList(), texts(b.path("lists")), text(b, "synopsis", 20_000), positive(b, "publishedYear"),
                text(b, "publisher", 200), date(b, "dateStarted"), date(b, "dateFinished"), positive(b, "progressPercent"), seconds == 0 ? null : seconds);
    }

    /** Mismo título, autor y número de saga: es el mismo libro aunque cambie la edición. */
    String sameBookKey() {
        return TextKeys.key(title) + "|" + (authors.isEmpty() ? "" : TextKeys.key(authors.get(0))) + "|" + (seriesNumber == null ? "" : seriesNumber.stripTrailingZeros().toPlainString());
    }

    /** Texto sin etiquetas ni caracteres de control; null si no hay. */
    private static String text(JsonNode n, String field, int max) {
        return n.path(field).isTextual() ? clean(n.path(field).asText(), max) : null;
    }

    static String clean(String s, int max) {
        String t = s.replaceAll("(?i)<br\\s*/?>|</p>", "\n").replaceAll("</?[a-zA-Z][^<>]*>", "").replace("&quot;", "\"").replace("&#39;", "'").replace("&nbsp;", " ")
                .replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&").replaceAll("[\\p{Cntrl}&&[^\n]]+", " ").replaceAll("\n{3,}", "\n\n").strip();
        return t.isEmpty() ? null : t.length() > max ? t.substring(0, max) : t;
    }

    private static List<String> texts(JsonNode a) {
        List<String> out = new ArrayList<>();
        for (JsonNode n : a) {
            String t = n.isTextual() ? clean(n.asText(), 200) : null;
            if (t != null) out.add(t);
        }
        return out;
    }

    private static BigDecimal number(JsonNode n, String field) {
        return n.path(field).isNumber() ? n.path(field).decimalValue() : null;
    }

    private static Integer positive(JsonNode n, String field) {
        JsonNode v = n.path(field);
        return v.canConvertToInt() && v.asInt() > 0 ? v.asInt() : null;
    }

    private static LocalDate date(JsonNode n, String field) {
        try {
            return n.path(field).isTextual() ? Instant.parse(n.path(field).asText()).atZone(ZONE).toLocalDate() : null;
        } catch (DateTimeException e) {
            return null;
        }
    }
}
