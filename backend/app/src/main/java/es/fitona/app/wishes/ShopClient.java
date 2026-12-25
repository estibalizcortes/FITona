package es.fitona.app.wishes;

import jakarta.enterprise.context.ApplicationScoped;
import java.io.IOException;
import java.io.InputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Descarga la página de UN producto guardado por la persona. La dirección la escribe ella, así que solo se admite https hacia
 * direcciones públicas de Internet (también tras cada redirección). Se identifica como FITona y no intenta saltarse bloqueos.
 */
@ApplicationScoped
public class ShopClient {

    /** {@code status}: valor de WISHES.LAST_STATUS. */
    public static class ShopException extends Exception {
        public final String status;

        public ShopException(String status) {
            super(status);
            this.status = status;
        }
    }

    private static final int MAX_BYTES = 4_000_000;
    private static final int MAX_REDIRECTS = 4;
    private static final Pattern CHARSET = Pattern.compile("charset=\"?([\\w-]+)", Pattern.CASE_INSENSITIVE);
    /** Decisión de producto: FITona no lee precios de supermercados (docs/producto/C-funcionalidades.md). */
    private static final List<String> SUPERMARKETS = List.of("mercadona.es", "carrefour.es", "dia.es", "lidl.es", "aldi.es", "alcampo.es", "eroski.es", "consum.es",
            "hipercor.es", "ahorramas.com", "bonpreuesclat.cat", "condisline.com", "froiz.com", "gadisline.com", "masymas.com", "supersol.es", "soysuper.com");

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).followRedirects(HttpClient.Redirect.NEVER).build();

    /** Comprueba la forma de la dirección (sin salir a la red) y que no sea de un supermercado. */
    public static URI check(String url) {
        URI u = https(url);
        String host = u.getHost().toLowerCase(Locale.ROOT);
        if (SUPERMARKETS.stream().anyMatch(s -> host.equals(s) || host.endsWith("." + s))) {
            throw new IllegalArgumentException("FITona no lee precios de supermercados. Puedes guardar el deseo sin enlace y apuntar el precio a mano.");
        }
        return u;
    }

    /** Una dirección https normal: sin usuario, sin otros puertos y con un nombre de Internet (no una IP). */
    public static URI https(String url) {
        URI u;
        try {
            u = URI.create(url.strip());
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("El enlace no es válido. Cópialo entero.");
        }
        String host = u.getHost() == null ? "" : u.getHost().toLowerCase(Locale.ROOT);
        if (!"https".equalsIgnoreCase(u.getScheme()) || u.getRawUserInfo() != null || (u.getPort() != -1 && u.getPort() != 443)
                || !host.matches("([a-z0-9-]+\\.)+[a-z][a-z0-9-]+")) {
            throw new IllegalArgumentException("El enlace tiene que ser una página de Internet y empezar por https://");
        }
        return u;
    }

    public String fetch(String url) throws ShopException {
        URI u = check(url);
        try {
            for (int i = 0; i <= MAX_REDIRECTS; i++) {
                for (InetAddress a : InetAddress.getAllByName(u.getHost())) if (!isPublic(a)) throw new ShopException("UNREADABLE");
                // shortcut: HttpClient vuelve a resolver el nombre (lo cubre la caché DNS de 30 s de Java); fijar la IP si el servidor llega a tener red interna.
                HttpRequest req = HttpRequest.newBuilder(u).timeout(Duration.ofSeconds(12))
                        .header("User-Agent", "FITona/1.0 (uso personal)").header("Accept", "text/html").header("Accept-Language", "es-ES,es;q=0.9").GET().build();
                HttpResponse<InputStream> res = http.send(req, HttpResponse.BodyHandlers.ofInputStream());
                try (InputStream in = res.body()) {
                    int s = res.statusCode();
                    if (s / 100 == 3) {
                        u = check(u.resolve(res.headers().firstValue("Location").orElseThrow(() -> new ShopException("UNREADABLE"))).toString());
                        continue;
                    }
                    if (s == 404 || s == 410) throw new ShopException("GONE");
                    if (s == 401 || s == 403 || s == 429 || s == 503) throw new ShopException("BLOCKED");
                    if (s != 200) throw new ShopException("UNREADABLE");
                    // El límite de tiempo de la petición no cubre un cuerpo que llega a cuentagotas.
                    CompletableFuture.delayedExecutor(15, TimeUnit.SECONDS).execute(() -> close(in));
                    return new String(in.readNBytes(MAX_BYTES), charset(res.headers().firstValue("Content-Type").orElse("")));
                }
            }
        } catch (IOException | IllegalArgumentException e) {
            throw new ShopException("UNREADABLE");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new ShopException("UNREADABLE");
        }
        throw new ShopException("UNREADABLE");
    }

    static boolean isPublic(InetAddress a) {
        if (a.isAnyLocalAddress() || a.isLoopbackAddress() || a.isLinkLocalAddress() || a.isSiteLocalAddress() || a.isMulticastAddress()) return false;
        byte[] b = a.getAddress();
        int x = b[0] & 0xFF, y = b[1] & 0xFF;
        if (a instanceof Inet4Address) return x != 0 && x < 224 && !(x == 100 && y >= 64 && y < 128) && !(x == 192 && y == 0) && !(x == 198 && (y == 18 || y == 19));
        // IPv6: solo direcciones globales, sin las que encapsulan una IPv4 (6to4 y Teredo).
        return (x & 0xE0) == 0x20 && !(x == 0x20 && y == 0x02) && !(x == 0x20 && y == 0x01 && b[2] == 0 && b[3] == 0);
    }

    private static Charset charset(String type) {
        Matcher m = CHARSET.matcher(type);
        try {
            return m.find() ? Charset.forName(m.group(1)) : StandardCharsets.UTF_8;
        } catch (IllegalArgumentException e) {
            return StandardCharsets.UTF_8;
        }
    }

    private static void close(InputStream in) {
        try {
            in.close();
        } catch (IOException e) {
            // Ya estaba cerrado.
        }
    }
}
