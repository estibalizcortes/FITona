package es.fitona.app.wishes;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.json.JsonReadFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * Lógica pura (sin red ni base de datos): lee el precio de los datos que la propia tienda publica para los buscadores (JSON-LD de schema.org,
 * microdatos o etiquetas meta). Lo que no está claro queda como desconocido (null); nunca se rellena con un valor supuesto.
 */
public final class PriceReader {

    /** {@code variantFound}: el precio es el de la talla pedida; si no, es el general del producto. {@code variants}: tallas que lista la página. */
    public record Reading(String title, BigDecimal price, Boolean inStock, boolean variantFound, List<String> variants) {}

    private record Option(String size, List<String> labels, BigDecimal price, Boolean inStock) {}

    private static final ObjectMapper JSON = JsonMapper.builder().enable(JsonReadFeature.ALLOW_UNESCAPED_CONTROL_CHARS).build();
    public static final Pattern LD = Pattern.compile("<script[^>]*application/ld\\+json[^>]*>(.*?)</script>", Pattern.DOTALL | Pattern.CASE_INSENSITIVE);
    private static final Pattern TAG = Pattern.compile("<[a-z][^<>]*\\b(?:property|name|itemprop)\\s*=[^<>]*>", Pattern.CASE_INSENSITIVE);
    private static final Pattern ATTR = Pattern.compile("([\\w:-]+)\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')");
    private static final BigDecimal MAX = new BigDecimal("99999999");

    private PriceReader() {}

    public static Reading read(String html, String variant) {
        Map<String, String> meta = meta(html);
        JsonNode product = product(html);
        List<Option> options = new ArrayList<>();
        if (product != null) {
            for (JsonNode v : list(product.path("hasVariant"))) offers(v, options);
            if (options.isEmpty()) offers(product, options);
        }
        String title = clean(product != null && product.path("name").isTextual() ? product.path("name").asText() : meta.get("og:title"));
        List<String> sizes = options.stream().map(Option::size).filter(s -> s != null).distinct().limit(60).toList();
        String wanted = size(variant);
        List<Option> mine = wanted.isEmpty() ? List.of() : options.stream().filter(o -> o.labels().stream().anyMatch(l -> size(l).equals(wanted))).toList();
        if (!mine.isEmpty()) return reading(title, mine, true, sizes);
        if (!options.isEmpty()) return reading(title, options, wanted.isEmpty(), sizes);
        BigDecimal price = null;
        if ("EUR".equalsIgnoreCase(first(meta, "product:price:currency", "og:price:currency", "pricecurrency"))) {
            price = price(first(meta, "product:sale_price:amount", "product:price:amount", "og:price:amount", "price"));
        }
        return new Reading(title, price, stock(first(meta, "product:availability", "og:availability", "availability")), wanted.isEmpty(), List.of());
    }

    /** El más barato de lo que se puede comprar; si todo está agotado, el más barato a secas. */
    private static Reading reading(String title, List<Option> options, boolean found, List<String> sizes) {
        boolean gone = options.stream().allMatch(o -> Boolean.FALSE.equals(o.inStock()));
        List<Option> usable = gone ? options : options.stream().filter(o -> !Boolean.FALSE.equals(o.inStock())).toList();
        Boolean stock = gone ? Boolean.FALSE : usable.stream().anyMatch(o -> Boolean.TRUE.equals(o.inStock())) ? Boolean.TRUE : null;
        return new Reading(title, usable.stream().map(Option::price).min(BigDecimal::compareTo).orElseThrow(), stock, found, sizes);
    }

    /** El producto principal de la página. Las listas de «también te puede gustar» (ItemList) no cuentan. */
    private static JsonNode product(String html) {
        List<JsonNode> found = new ArrayList<>();
        Matcher m = LD.matcher(html);
        while (m.find()) {
            try {
                for (JsonNode n : list(JSON.readTree(m.group(1).strip()))) {
                    if (n.has("@graph")) found.addAll(list(n.path("@graph")));
                    else found.add(n.path("mainEntity").isObject() ? n.path("mainEntity") : n);
                }
            } catch (JsonProcessingException e) {
                // Un bloque mal escrito por la tienda no impide leer los demás.
            }
        }
        return Stream.of("ProductGroup", "Product").flatMap(t -> found.stream().filter(n -> is(n, t))).findFirst().orElse(null);
    }

    private static boolean is(JsonNode n, String type) {
        return list(n.path("@type")).stream().anyMatch(t -> t.asText().endsWith(type));
    }

    private static void offers(JsonNode product, List<Option> out) {
        for (JsonNode o : list(product.path("offers"))) {
            List<JsonNode> inner = list(o.path("offers"));
            for (JsonNode offer : inner.isEmpty() ? List.of(o) : inner) {
                JsonNode spec = list(offer.path("priceSpecification")).stream().filter(s -> !s.path("priceType").asText().matches(".*(List|Strikethrough|SRP|MSRP).*")).findFirst().orElse(offer);
                BigDecimal price = Stream.of(offer.path("price"), spec.path("price"), offer.path("lowPrice")).map(p -> price(p.asText(""))).filter(p -> p != null).findFirst().orElse(null);
                String currency = Stream.of(offer, spec, o).map(n -> n.path("priceCurrency").asText("")).filter(c -> !c.isEmpty()).findFirst().orElse("");
                if (price == null || !currency.equalsIgnoreCase("EUR")) continue;
                List<String> labels = new ArrayList<>();
                String size = null;
                for (JsonNode n : List.of(offer, offer.path("itemOffered"), product)) {
                    for (JsonNode s : list(n.path("size"))) labels.add(size = clean(s.isObject() ? s.path("name").asText() : s.asText()));
                    for (JsonNode p : list(n.path("additionalProperty"))) {
                        if (p.path("name").asText().toLowerCase(Locale.ROOT).matches("talla.*|size|número")) labels.add(size = clean(p.path("value").asText()));
                    }
                }
                // Sin campo de talla, muchas tiendas la ponen en el nombre: «Zapatilla X - Negro / 43».
                for (JsonNode n : List.of(offer, offer.path("itemOffered"), product)) {
                    String[] parts = clean(n.path("name").asText("")).split("\\s+[/|–-]\\s+|,\\s+");
                    for (int i = 0; i < parts.length; i++) {
                        if (parts.length > 1 || n != product) labels.add(parts[i]);
                    }
                    if (size == null && parts.length > 1 && n != product) size = parts[parts.length - 1];
                }
                out.add(new Option(size == null || size.isBlank() || size.length() > 40 ? null : size, labels, price, stock(offer.path("availability").asText(null))));
            }
        }
    }

    /** Talla comparable: «EU 43», «Talla 43» y «43» son la misma; «43 1/3» es otra. */
    static String size(String s) {
        return s == null ? "" : s.toUpperCase(Locale.ROOT).replaceAll("\\b(TALLA|SIZE|EUR|EU)\\b|\\b(?:EUR|EU)(?=\\d)", " ").replace(',', '.').replaceAll("\\s+", " ").strip();
    }

    /** «89.00», «89,00», «1.299,00 €». Un solo punto con tres cifras detrás («1.299») es ambiguo: desconocido. */
    static BigDecimal price(String text) {
        if (text == null) return null;
        String s = text.replaceAll("[\\s\\u00a0€]|EUR", "");
        if (s.matches("\\d{1,3}(\\.\\d{3})*,\\d{1,2}")) s = s.replace(".", "").replace(',', '.');
        else if (s.matches("\\d{1,3}(,\\d{3})+\\.\\d{1,2}")) s = s.replace(",", "");
        else if (s.matches("\\d+,\\d{1,2}")) s = s.replace(',', '.');
        else if (!s.matches("\\d+(\\.(\\d{1,2}|\\d{4,}))?")) return null;
        BigDecimal v = new BigDecimal(s).setScale(2, RoundingMode.HALF_UP);
        return v.signum() <= 0 || v.compareTo(MAX) > 0 ? null : v;
    }

    private static Boolean stock(String s) {
        if (s == null) return null;
        String v = s.toLowerCase(Locale.ROOT).replaceAll("[\\s_-]", "");
        if (v.endsWith("outofstock") || v.endsWith("soldout") || v.endsWith("discontinued") || v.endsWith("oos")) return false;
        return v.endsWith("instock") || v.endsWith("limitedavailability") || v.endsWith("onlineonly") ? Boolean.TRUE : null;
    }

    public static Map<String, String> meta(String html) {
        Map<String, String> out = new HashMap<>();
        Matcher tags = TAG.matcher(html);
        while (tags.find()) {
            Map<String, String> a = new HashMap<>();
            Matcher m = ATTR.matcher(tags.group());
            while (m.find()) a.put(m.group(1).toLowerCase(Locale.ROOT), m.group(2) != null ? m.group(2) : m.group(3));
            String key = first(a, "property", "itemprop", "name"), value = first(a, "content", "href");
            if (key != null && value != null) out.putIfAbsent(key.toLowerCase(Locale.ROOT), value);
        }
        return out;
    }

    private static String first(Map<String, String> m, String... keys) {
        return Stream.of(keys).map(m::get).filter(v -> v != null && !v.isBlank()).findFirst().orElse(null);
    }

    private static List<JsonNode> list(JsonNode n) {
        if (n.isMissingNode() || n.isNull()) return List.of();
        List<JsonNode> out = new ArrayList<>();
        if (n.isArray()) n.forEach(out::add);
        else out.add(n);
        return out;
    }

    private static String clean(String s) {
        String t = decode(s);
        return t != null && t.length() > 160 ? t.substring(0, 160).strip() : t;
    }

    /** Texto de una página sin los códigos del HTML ni saltos. */
    public static String decode(String s) {
        return s == null ? null : s.replace("&quot;", "\"").replace("&#39;", "'").replace("&#x27;", "'").replace("&nbsp;", " ").replace("&amp;", "&").replaceAll("[\\p{Cntrl}\\s]+", " ").strip();
    }
}
