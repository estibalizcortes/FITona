package es.fitona.app.ideas;

import es.fitona.app.wishes.ShopClient;
import java.net.URI;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** De qué plataforma es un enlace y cuál es su vídeo. Solo mira la dirección: no sale a la red. */
public final class IdeaLinks {

    /** {@code ref}: identificador del vídeo; null si la dirección no lo lleva (por ejemplo, un enlace corto de TikTok). */
    public record Link(String platform, String ref, String url) {}

    private static final Pattern YOUTUBE = Pattern.compile("^/(?:shorts|live|embed|v)/([\\w-]{11})(?:/|$)");
    private static final Pattern YOUTUBE_QUERY = Pattern.compile("(?:^|&)v=([\\w-]{11})(?:&|$)");
    private static final Pattern YOUTUBE_SHORT = Pattern.compile("^/([\\w-]{11})(?:/|$)");
    private static final Pattern TIKTOK = Pattern.compile("/(?:video|photo)/(\\d{5,25})(?:/|$)");
    private static final Pattern INSTAGRAM = Pattern.compile("^/(?:[\\w.]+/)?(?:p|reels?|tv)/([\\w-]{5,40})(?:/|$)");

    private IdeaLinks() {}

    public static Link of(String raw) {
        URI u = ShopClient.https(raw);
        String host = u.getHost().toLowerCase(Locale.ROOT), path = u.getRawPath() == null ? "" : u.getRawPath();
        if (host.equals("youtu.be") || under(host, "youtube.com")) {
            String id = host.equals("youtu.be") ? find(YOUTUBE_SHORT, path) : path.equals("/watch") && u.getRawQuery() != null ? find(YOUTUBE_QUERY, u.getRawQuery()) : find(YOUTUBE, path);
            return new Link("YOUTUBE", id, id == null ? u.toString() : "https://www.youtube.com/watch?v=" + id);
        }
        // Lo que va detrás de «?» en TikTok e Instagram identifica a quien comparte: no se guarda.
        if (under(host, "tiktok.com")) return new Link("TIKTOK", find(TIKTOK, path), "https://" + host + path);
        if (under(host, "instagram.com")) return new Link("INSTAGRAM", find(INSTAGRAM, path), "https://www.instagram.com" + path);
        return new Link("WEB", null, u.toString());
    }

    private static boolean under(String host, String domain) {
        return host.equals(domain) || host.endsWith("." + domain);
    }

    private static String find(Pattern p, String s) {
        Matcher m = p.matcher(s);
        return m.find() ? m.group(1) : null;
    }
}
