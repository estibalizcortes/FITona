package es.fitona.app.ideas;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;
import java.util.stream.Stream;

/** La ficha de una inspiración. Cada dato lleva de dónde sale; lo que no se sabe no aparece (nunca se rellena con un valor supuesto). */
public record IdeaCard(@Valid Fact summary, @Valid Fact servings, @NotNull @Size(max = 80) List<@NotNull @Valid Fact> items,
                       @NotNull @Size(max = 60) List<@NotNull @Valid Fact> steps, @NotNull @Size(max = 40) List<@NotNull @Valid Fact> points,
                       @NotNull @Size(max = 40) List<@NotNull @Valid Work> works, @NotNull @Size(max = 10) List<@NotNull @Pattern(regexp = SOURCE) String> sources, boolean done) {

    /** USER: escrito o corregido por la persona. AI: resumen redactado por la IA. El resto, la parte del original de la que sale. */
    static final String SOURCE = "VIDEO|IMAGE|DESCRIPTION|COMMENT|PAGE|TEXT|USER|AI";
    static final String AT = "\\d{1,2}(:[0-5]\\d){1,2}";
    static final IdeaCard EMPTY = new IdeaCard(null, null, List.of(), List.of(), List.of(), List.of(), List.of(), false);

    /** {@code at}: minuto del vídeo en el que se puede comprobar. */
    public record Fact(@NotBlank @Size(max = 1000) String text, @NotNull @Pattern(regexp = SOURCE) String from, @Pattern(regexp = AT) String at) {}

    /** Libro, película, serie o anime que se menciona. */
    public record Work(@NotBlank @Size(max = 200) String title, @Size(max = 160) String creator, @NotNull @Pattern(regexp = "BOOK|MOVIE|SERIES|ANIME|OTHER") String type,
                       @Size(max = 500) String note, @NotNull @Pattern(regexp = SOURCE) String from, @Pattern(regexp = AT) String at, @Valid Found found) {}

    /** Datos buscados FUERA del original y elegidos por la persona: siempre con la web y el día. */
    public record Found(@NotNull @Pattern(regexp = "AniList|Open Library|Google Books|Wikipedia") String source,
                        @NotNull @Size(max = 500) @Pattern(regexp = Found.URL) String url,
                        @NotBlank @Size(max = 300) String title, @Size(max = 600) String info,
                        @Size(max = 60_000) @Pattern(regexp = "data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+") String cover,
                        @DecimalMin("0") @Digits(integer = 6, fraction = 2) BigDecimal price, @NotNull LocalDate seenOn) {

        static final String URL = "https://(anilist\\.co|openlibrary\\.org|books\\.google\\.[a-z.]{2,6}|play\\.google\\.com|es\\.wikipedia\\.org)/\\S*";
    }

    /** Añade lo nuevo sin tocar lo que ya había: lo guardado puede estar corregido por la persona. */
    IdeaCard plus(IdeaCard more) {
        return new IdeaCard(summary == null ? more.summary : summary, servings == null ? more.servings : servings, join(items, more.items, Fact::text, 80), join(steps, more.steps, Fact::text, 60),
                join(points, more.points, Fact::text, 40), join(works, more.works, w -> w.title(), 40), Stream.concat(sources.stream(), more.sources.stream()).distinct().toList(), false);
    }

    private static <T> List<T> join(List<T> a, List<T> b, Function<T, String> key, int max) {
        List<T> out = new ArrayList<>(a);
        for (T t : b) if (out.size() < max && out.stream().noneMatch(o -> plain(key.apply(o)).equals(plain(key.apply(t))))) out.add(t);
        return out;
    }

    /** Para la lista: sin las portadas, que pesan. */
    IdeaCard light() {
        return new IdeaCard(summary, servings, items, steps, points, works.stream().map(w -> w.found == null ? w
                : new Work(w.title, w.creator, w.type, w.note, w.from, w.at, new Found(w.found.source, w.found.url, w.found.title, w.found.info, null, w.found.price, w.found.seenOn))).toList(), sources, done);
    }

    /** Solo letras y números, para comparar textos sin que cuenten tildes, signos ni emojis. */
    static String plain(String s) {
        return java.text.Normalizer.normalize(s, java.text.Normalizer.Form.NFKD).toLowerCase().replaceAll("\\p{M}", "").replaceAll("[^\\p{L}\\p{N}]+", " ").strip();
    }
}
