package es.fitona.app.ideas;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import es.fitona.app.ideas.IdeaCard.Found;
import es.fitona.app.recognize.AiGate;
import es.fitona.app.wishes.PriceReader;
import es.fitona.app.wishes.ShopClient;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.DateTimeException;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

/**
 * Lo que cada plataforma permite consultar de forma oficial y gratuita: YouTube y TikTok con su servicio para insertar vídeos, YouTube además
 * con su API si hay clave, y las demás webs con los datos que publican en su página. Instagram prohíbe extraer nada: no se le pide nada.
 * También las búsquedas de libros, cine y anime que hace la persona. Un fallo nunca impide guardar el enlace: solo falta ese dato.
 */
@ApplicationScoped
public class IdeaSources {

    /** Lo recuperado; null en lo que no se ha podido saber. */
    public record Info(String ref, String title, String author, String cover, String description, String comments, Integer seconds) {}

    private static final Logger LOG = Logger.getLogger(IdeaSources.class);
    private static final int MAX_TEXT = 15_000;
    private static final int MAX_COVER = 44_000;
    private static final String AGENT = "FITona/1.0 (uso personal)";
    private static final String COVERS = "https://(i\\.ytimg\\.com|s4\\.anilist\\.co|covers\\.openlibrary\\.org|books\\.google\\.com|upload\\.wikimedia\\.org)/\\S*";

    @ConfigProperty(name = "fitona.google.api-key")
    Optional<String> googleKey;

    @Inject
    ObjectMapper mapper;

    @Inject
    ShopClient web;

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).followRedirects(HttpClient.Redirect.NORMAL).build();

    /** ¿Hay clave para leer la descripción y los comentarios de YouTube y los precios de Google Books? */
    public boolean hasGoogleKey() {
        return googleKey.filter(k -> !k.isBlank()).isPresent();
    }

    public Info info(IdeaLinks.Link link) {
        return switch (link.platform()) {
            case "YOUTUBE" -> youtube(link);
            case "TIKTOK" -> {
                JsonNode o = get("https://www.tiktok.com/oembed?url=" + enc(link.url()));
                String id = o.path("embed_product_id").asText("");
                yield new Info(id.matches("\\d{5,25}") ? id : link.ref(), text(o, "title", 200), text(o, "author_name", 120), null, null, null, null);
            }
            case "WEB" -> page(link.url());
            default -> new Info(link.ref(), null, null, null, null, null, null);
        };
    }

    private Info youtube(IdeaLinks.Link link) {
        if (link.ref() == null) return new Info(null, null, null, null, null, null, null);
        JsonNode o = get("https://www.youtube.com/oembed?format=json&url=" + enc(link.url()));
        String description = null, comments = null, cover = o.isMissingNode() ? null : image("https://i.ytimg.com/vi/" + link.ref() + "/mqdefault.jpg");
        Integer seconds = null;
        if (hasGoogleKey()) {
            JsonNode v = google("https://youtube.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&id=" + link.ref()).path("items").path(0);
            description = cut(v.path("snippet").path("description").asText(""));
            try {
                if (v.path("contentDetails").hasNonNull("duration")) seconds = (int) Duration.parse(v.path("contentDetails").path("duration").asText()).toSeconds();
            } catch (DateTimeException e) {
                seconds = null;
            }
            JsonNode c = google("https://youtube.googleapis.com/youtube/v3/commentThreads?part=snippet&order=relevance&textFormat=plainText&maxResults=20&videoId=" + link.ref()).path("items");
            // Sin nombres: solo interesa lo que aportan.
            comments = cut(StreamSupport.stream(c.spliterator(), false).map(i -> i.path("snippet").path("topLevelComment").path("snippet").path("textDisplay").asText("").strip())
                    .filter(t -> !t.isEmpty()).map(t -> "- " + t).collect(Collectors.joining("\n")));
        }
        return new Info(link.ref(), text(o, "title", 200), text(o, "author_name", 120), cover == null ? null : cover.substring(cover.indexOf(',') + 1), description, comments, seconds);
    }

    private Info page(String url) {
        try {
            return page(mapper, web.fetch(url));
        } catch (ShopClient.ShopException | IllegalArgumentException e) {
            return new Info(null, null, null, null, null, null, null);
        }
    }

    /** Título y descripción de la página y los textos que publica como datos estructurados (los ingredientes de una receta, por ejemplo). */
    static Info page(ObjectMapper mapper, String html) {
        Map<String, String> m = PriceReader.meta(html);
        Set<String> texts = new LinkedHashSet<>();
        Stream.of("og:description", "description").map(m::get).map(PriceReader::decode).filter(Objects::nonNull).findFirst().ifPresent(texts::add);
        Matcher ld = PriceReader.LD.matcher(html);
        while (ld.find()) {
            try {
                collect(mapper.readTree(ld.group(1)), texts);
            } catch (IOException e) {
                LOG.debug("Datos estructurados ilegibles");
            }
        }
        String title = Stream.of("og:title", "twitter:title").map(m::get).map(PriceReader::decode).filter(Objects::nonNull).findFirst().orElse(null);
        return new Info(null, max(title, 200), max(PriceReader.decode(m.get("og:site_name")), 120), null, cut(String.join("\n", texts)), null, null);
    }

    private static void collect(JsonNode n, Set<String> out) {
        if (n.isContainerNode()) n.forEach(c -> collect(c, out));
        else if (n.isTextual()) {
            String s = PriceReader.decode(n.asText().replaceAll("<[^>]+>", " "));
            if (s != null && s.contains(" ") && !s.startsWith("http")) out.add(s);
        }
    }

    // ---------- Búsquedas fuera del original ----------

    /** Hasta tres candidatos: cuál es (si es alguno) lo decide la persona. null si la web no responde, que no es lo mismo que no encontrar nada. */
    public List<Found> search(String type, String q) {
        // Las portadas las trae el servidor: la aplicación no carga nada de otras webs.
        List<Found> found = candidates(type, q);
        return found == null ? null : found.parallelStream().map(f -> new Found(f.source(), f.url(), f.title(), f.info(), f.cover() == null ? null : image(f.cover()), f.price(), f.seenOn())).toList();
    }

    private List<Found> candidates(String type, String q) {
        return switch (type) {
            case "ANIME" -> anime(q);
            case "BOOK" -> hasGoogleKey() ? googleBooks(q) : openLibrary(q);
            default -> wikipedia(q);
        };
    }

    private List<Found> anime(String q) {
        ObjectNode body = mapper.createObjectNode().put("query", "query($q:String){Page(perPage:3){media(search:$q,type:ANIME){siteUrl title{romaji english} startDate{year} episodes coverImage{medium}}}}");
        body.putObject("variables").put("q", q);
        JsonNode r = send(HttpRequest.newBuilder(URI.create("https://graphql.anilist.co")).header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body.toString())));
        if (r.isMissingNode()) return null;
        List<Found> out = new ArrayList<>();
        for (JsonNode a : r.path("data").path("Page").path("media")) {
            String year = a.path("startDate").path("year").asText(""), eps = a.path("episodes").asText("");
            add(out, "AniList", a.path("siteUrl").asText(), a.path("title").path("romaji").asText(""),
                    dots(a.path("title").hasNonNull("english") ? a.path("title").path("english").asText() : "", num(year), num(eps).isEmpty() ? "" : eps + " episodios"), a.path("coverImage").path("medium").asText(""), null);
        }
        return out;
    }

    private List<Found> openLibrary(String q) {
        JsonNode r = get("https://openlibrary.org/search.json?limit=3&fields=key,title,author_name,first_publish_year,cover_i&q=" + enc(q));
        if (r.isMissingNode()) return null;
        List<Found> out = new ArrayList<>();
        for (JsonNode b : r.path("docs")) {
            String cover = b.path("cover_i").asText("");
            add(out, "Open Library", "https://openlibrary.org" + b.path("key").asText(), b.path("title").asText(""), dots(names(b.path("author_name")), num(b.path("first_publish_year").asText(""))),
                    num(cover).isEmpty() ? "" : "https://covers.openlibrary.org/b/id/" + cover + "-M.jpg", null);
        }
        return out;
    }

    private List<Found> googleBooks(String q) {
        JsonNode r = google("https://www.googleapis.com/books/v1/volumes?country=ES&maxResults=3&printType=books&q=" + enc(q));
        if (r.isMissingNode()) return null;
        List<Found> out = new ArrayList<>();
        for (JsonNode b : r.path("items")) {
            JsonNode v = b.path("volumeInfo"), p = b.path("saleInfo").path("retailPrice");
            // El precio es el del libro electrónico en Google Play: es el único que da este servicio.
            BigDecimal price = "EUR".equals(p.path("currencyCode").asText()) && p.path("amount").isNumber() ? p.path("amount").decimalValue().setScale(2, RoundingMode.HALF_UP) : null;
            add(out, "Google Books", v.path("infoLink").asText("").replaceFirst("^http:", "https:"), v.path("title").asText(""), dots(names(v.path("authors")), v.path("publisher").asText(""), v.path("publishedDate").asText("")),
                    v.path("imageLinks").path("thumbnail").asText("").replaceFirst("^http:", "https:"), price);
        }
        return out;
    }

    private List<Found> wikipedia(String q) {
        JsonNode r = get("https://es.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&generator=search&gsrlimit=3&prop=extracts%7Cpageimages%7Cinfo&inprop=url&exintro=1&explaintext=1&exsentences=2&exlimit=3&piprop=thumbnail&pithumbsize=300&gsrsearch=" + enc(q));
        if (r.isMissingNode()) return null;
        JsonNode pages = r.path("query").path("pages");
        List<Found> out = new ArrayList<>();
        StreamSupport.stream(pages.spliterator(), false).sorted((a, b) -> Integer.compare(a.path("index").asInt(), b.path("index").asInt()))
                .forEach(p -> add(out, "Wikipedia", p.path("fullurl").asText(""), p.path("title").asText(""), p.path("extract").asText(""), p.path("thumbnail").path("source").asText(""), null));
        return out;
    }

    /**
     * Portadas en Open Library: primero la de esa edición (por ISBN) y, si no la tiene, la de otra del mismo libro (por título y autor).
     * {@code books}: clave → {isbn o null, título, primer autor o null}. Devuelve clave → portada, con null si no hay; la clave falta si la web no ha respondido.
     */
    public Map<String, String> covers(Map<String, String[]> books) {
        Map<String, String> out = new LinkedHashMap<>();
        String keys = books.values().stream().map(b -> b[0]).filter(Objects::nonNull).map(i -> "ISBN:" + i).collect(Collectors.joining(","));
        JsonNode editions = keys.isEmpty() ? mapper.createObjectNode() : get("https://openlibrary.org/api/books?format=json&jscmd=data&bibkeys=" + enc(keys));
        if (editions.isMissingNode()) return out;
        // De uno en uno: Open Library corta las conexiones si se le pide mucho a la vez.
        for (Map.Entry<String, String[]> e : books.entrySet()) {
            String[] b = e.getValue();
            String url = editions.path("ISBN:" + b[0]).path("cover").path("medium").asText("");
            if (url.isEmpty()) {
                JsonNode r = get("https://openlibrary.org/search.json?limit=1&fields=cover_i&title=" + enc(b[1]) + (b[2] == null ? "" : "&author=" + enc(b[2])));
                if (r.isMissingNode()) break;
                String id = num(r.path("docs").path(0).path("cover_i").asText(""));
                url = id.isEmpty() ? "" : "https://covers.openlibrary.org/b/id/" + id + "-M.jpg";
            }
            out.put(e.getKey(), url.isEmpty() ? null : image(url));
        }
        return out;
    }

    private static void add(List<Found> out, String source, String url, String title, String info, String cover, BigDecimal price) {
        if (title.isBlank() || url.length() > 500 || !url.matches(Found.URL)) return;
        out.add(new Found(source, url, max(title.strip(), 300), max(info.strip(), 600), cover.matches(COVERS) ? cover : null, price, LocalDate.now(ZoneId.of("Europe/Madrid"))));
    }

    // ---------- Red ----------

    /** Imagen pequeña como «data:»; null si no llega, pesa demasiado o no es una imagen. {@code url}: solo de {@link #COVERS}. */
    protected String image(String url) {
        if (!url.matches(COVERS)) return null;
        try {
            HttpResponse<InputStream> r = http.send(HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(8)).header("User-Agent", AGENT).GET().build(), HttpResponse.BodyHandlers.ofInputStream());
            try (InputStream in = r.body()) {
                byte[] b = in.readNBytes(MAX_COVER + 1);
                if (r.statusCode() != 200 || b.length > MAX_COVER) return null;
                String data = Base64.getEncoder().encodeToString(b);
                for (String mime : List.of("image/jpeg", "image/png", "image/webp")) {
                    try {
                        AiGate.decode(data, mime);
                        return "data:" + mime + ";base64," + data;
                    } catch (IllegalArgumentException e) {
                        LOG.debugf("No es %s", mime);
                    }
                }
            }
        } catch (IOException e) {
            LOG.infof("Portada no disponible (%s)", e.getClass().getSimpleName());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        return null;
    }

    private JsonNode get(String url) {
        return send(HttpRequest.newBuilder(URI.create(url)).GET());
    }

    private JsonNode google(String url) {
        return send(HttpRequest.newBuilder(URI.create(url)).header("x-goog-api-key", googleKey.orElseThrow().strip()).GET());
    }

    /** Nodo vacío si no responde o responde mal: lo que falta se dice en la ficha, no es un error. */
    protected JsonNode send(HttpRequest.Builder b) {
        HttpRequest req = b.timeout(Duration.ofSeconds(10)).header("User-Agent", AGENT).header("Accept", "application/json").build();
        try {
            HttpResponse<String> r = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (r.statusCode() == 200) return mapper.readTree(r.body());
            LOG.infof("%s respondió con el código %d", req.uri().getHost(), r.statusCode());
        } catch (IOException e) {
            LOG.infof("%s no disponible (%s)", req.uri().getHost(), e.getClass().getSimpleName());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        return mapper.missingNode();
    }

    private static String text(JsonNode n, String field, int max) {
        return max(n.path(field).asText(""), max);
    }

    private static String max(String s, int max) {
        return s == null || s.isBlank() ? null : s.length() > max ? s.substring(0, max).strip() : s.strip();
    }

    private static String cut(String s) {
        return max(s, MAX_TEXT);
    }

    private static String names(JsonNode n) {
        return StreamSupport.stream(n.spliterator(), false).limit(3).map(JsonNode::asText).collect(Collectors.joining(", "));
    }

    private static String num(String s) {
        return s.matches("[1-9]\\d*") ? s : "";
    }

    private static String dots(String... parts) {
        return Stream.of(parts).filter(p -> !p.isBlank()).collect(Collectors.joining(" · "));
    }

    private static String enc(String s) {
        return URLEncoder.encode(s, StandardCharsets.UTF_8);
    }
}
