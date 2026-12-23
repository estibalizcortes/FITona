package es.fitona.app.shopping;

import es.fitona.app.api.FoodDto;
import es.fitona.app.catalog.FoodService;
import es.fitona.app.goal.NutritionTargetsResource;
import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import es.fitona.app.security.CurrentUser;
import jakarta.inject.Inject;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.NotFoundException;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Lista de la compra y lo que la persona más usa según su diario (cálculo determinista, sin IA). Nada se añade a la lista sin que ella lo pida. */
@Path("/api/v1/shopping")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class ShoppingResource {

    static final int DAYS = 28;
    private static final int MAX_ITEMS = 300;

    public record Item(UUID id, String name, String note, boolean checked, String category, String icon, int order, BigDecimal price, String addedBy, String checkedBy) {}

    public record Alternative(long foodId, String name, String reason) {}

    public record Usual(long foodId, String name, int days, String category, String icon, int order, Alternative swap) {}

    /** {@code swaps}: cambio posible para cada producto por su nombre. {@code ideas}: alimentos que acercan al objetivo de proteína, si la media se queda corta. */
    public record Shopping(List<Item> items, List<Usual> usual, int loggedDays, Map<String, Alternative> swaps, Ideas ideas, ShoppingShare.Share share) {}

    public record Ideas(String text, List<Food> foods) {}

    public record Food(long foodId, String name) {}

    public record Add(Long foodId, @Size(max = 150) String name, @Size(max = 200) String note) {}

    public record Many(@NotNull @Size(min = 1, max = 50) List<@NotBlank @Size(max = 150) String> names) {}

    /** Solo cambia lo que llega. {@code clearPrice}: quita el precio. */
    public record Change(Boolean checked, @DecimalMin("0.01") @DecimalMax("9999.99") @Digits(integer = 4, fraction = 2) BigDecimal price, boolean clearPrice) {}

    private record Eaten(long foodId, String name, LocalDate date, String category, String icon, int order) {}

    private record Row(LocalDate date, Double kcal, Double fiber, Double satFat, Double salt, Double protein) {}

    private record Known(long id, Swaps.Nutrients per100) {}

    @Inject
    Db db;

    @Inject
    CurrentUser user;

    @Inject
    FoodService foods;

    @Inject
    ShoppingShare share;

    @Inject
    NutritionTargetsResource targets;

    @GET
    public Shopping get() {
        List<Row> rows = db.query("SELECT e.EATEN_ON, i.ENERGY_KCAL, i.FIBER_G, i.SAT_FAT_G, i.SALT_G, i.PROTEIN_G FROM FOOD_LOG_ENTRIES e JOIN FOOD_LOG_ITEMS i ON i.ENTRY_ID = e.ID "
                + "WHERE e.USER_ID = ? AND e.DELETED_AT IS NULL AND e.EATEN_ON BETWEEN ? AND ?", this::period,
                rs -> new Row(rs.getObject(1, LocalDate.class), num(rs, 2), num(rs, 3), num(rs, 4), num(rs, 5), num(rs, 6)));
        int days = (int) rows.stream().map(Row::date).distinct().count();
        Swaps.Diet diet = diet(rows, days);
        Map<String, Known> known = catalog();
        Map<String, Swaps.Nutrients> per100 = new HashMap<>();
        known.forEach((k, v) -> per100.put(k, v.per100()));
        List<Usual> usual = usual(diet, known, per100);
        Map<String, Alternative> swaps = new HashMap<>();
        Set<String> eaten = usual.stream().map(Usual::name).collect(java.util.stream.Collectors.toSet());
        for (Swaps.Swap s : Swaps.ALL) {
            if (s.goal() == Swaps.Goal.VARIETY || s.goal() == Swaps.Goal.VARIETY_FIBER) continue; // alternar solo tiene sentido con lo que ya usa
            String why = Swaps.reason(s, diet, per100, eaten);
            if (why != null) swaps.putIfAbsent(Swaps.shopName(s.from()), new Alternative(known.get(s.to()).id(), Swaps.shopName(s.to()), why));
        }
        return new Shopping(items(), usual, days, swaps, ideas(rows, days), share.current());
    }

    /** La lista en uso, sin el resto de cálculos: es lo que se consulta cada pocos segundos en una lista compartida. */
    @GET
    @Path("/items")
    public List<Item> items() { return items(share.listId()); }

    /** Varios productos de una vez (por ejemplo, los de un mensaje pegado y ya revisado). */
    @POST
    @Path("/items/batch")
    public Response addMany(@NotNull @Valid Many req) {
        for (String n : req.names()) add(new Add(null, n, null));
        return Response.status(201).entity(items()).build();
    }

    private static final List<String> PROTEIN = List.of("Pechuga de pollo (cruda)", "Huevo de gallina", "Atún al natural (escurrido)", "Merluza", "Lentejas cocidas", "Garbanzos cocidos", "Skyr", "Queso cottage", "Tofu");

    /** Solo si hay objetivo, al menos tres días apuntados con todas las proteínas conocidas y la media queda por debajo del 85 %. */
    private Ideas ideas(List<Row> rows, int days) {
        Integer target = targets.get().effective().proteinG();
        if (target == null || days < 3 || rows.stream().anyMatch(r -> r.protein() == null)) return null;
        long avg = Math.round(rows.stream().mapToDouble(Row::protein).sum() / days);
        if (avg >= target * 0.85) return null;
        List<Food> foods = db.query("SELECT ID, CANONICAL_NAME FROM FOODS WHERE OWNER_USER_ID IS NULL AND CANONICAL_NAME IN (" + String.join(",", java.util.Collections.nCopies(PROTEIN.size(), "?")) + ")",
                ps -> { for (int i = 0; i < PROTEIN.size(); i++) ps.setString(i + 1, PROTEIN.get(i)); }, rs -> new Food(rs.getLong(1), Swaps.shopName(rs.getString(2))));
        return new Ideas("Tu objetivo es de " + target + " g de proteína al día y en lo apuntado salen unos " + avg + " g. Si apuntas todo lo que comes, estos alimentos te acercan:", foods);
    }

    @POST
    @Path("/items")
    public Response add(@NotNull @Valid Add req) {
        String name = req.name() == null ? "" : req.name().strip();
        Long food = null;
        if (req.foodId() != null) {
            food = req.foodId();
            String known = db.queryOne("SELECT CANONICAL_NAME FROM FOODS WHERE ID = ? AND (OWNER_USER_ID IS NULL OR OWNER_USER_ID = ?)", ps -> {
                ps.setLong(1, req.foodId());
                ps.setBytes(2, me());
            }, rs -> rs.getString(1));
            if (known == null) throw new NotFoundException();
            name = Swaps.shopName(known);
        } else if (!name.isEmpty()) {
            food = foods.search(user.id(), name, 1, null).stream().map(FoodDto::foodId).findFirst().orElse(null); // solo para saber en qué apartado va
        }
        if (name.isEmpty()) throw new IllegalArgumentException("Escribe qué quieres comprar.");
        share.ensureOwnList();
        UUID list = share.listId();
        // El identificador sale del nombre: dos toques seguidos o repetir un producto no lo duplican.
        byte[] id = Ids.toRaw(UUID.nameUUIDFromBytes((list + "|" + name.toLowerCase(Locale.ROOT)).getBytes(StandardCharsets.UTF_8)));
        String text = name;
        Long foodId = food;
        String note = req.note() == null || req.note().isBlank() ? null : req.note().strip();
        if (setChecked(id, false) == 0) {
            if (items().size() >= MAX_ITEMS) throw new IllegalArgumentException("La lista ya tiene " + MAX_ITEMS + " productos. Quita lo comprado para añadir más.");
            try {
                db.update("INSERT INTO SHOPPING_LIST_ITEMS (ID, LIST_ID, FOOD_ID, FREE_TEXT, NOTE, ITEM_ORIGIN, ADDED_BY_USER_ID) VALUES (?, ?, ?, ?, ?, ?, ?)", ps -> {
                    ps.setBytes(1, id);
                    ps.setBytes(2, Ids.toRaw(list));
                    ps.setObject(3, foodId, java.sql.Types.BIGINT);
                    ps.setString(4, text);
                    ps.setString(5, note);
                    ps.setString(6, req.foodId() == null ? "MANUAL" : "STAPLE");
                    ps.setBytes(7, me());
                });
            } catch (Db.DataAccessException e) {
                if (!e.isUnique()) throw e;
            }
        }
        return Response.status(201).entity(items()).build();
    }

    @PUT
    @Path("/items/{id}")
    public List<Item> change(@PathParam("id") UUID id, @NotNull @Valid Change req) {
        if (req.checked() != null && setChecked(Ids.toRaw(id), req.checked()) == 0) throw new NotFoundException();
        if (req.price() != null || req.clearPrice()) {
            int n = db.update("UPDATE SHOPPING_LIST_ITEMS SET ESTIMATED_PRICE = ?, PRICE_KIND = ? WHERE ID = ? AND LIST_ID = ?", ps -> {
                ps.setBigDecimal(1, req.clearPrice() ? null : req.price());
                ps.setString(2, req.clearPrice() ? null : "MANUAL");
                ps.setBytes(3, Ids.toRaw(id));
                ps.setBytes(4, Ids.toRaw(share.listId()));
            });
            if (n == 0) throw new NotFoundException();
        }
        return items();
    }

    @DELETE
    @Path("/items/{id}")
    public Response remove(@PathParam("id") UUID id) {
        int n = db.update("DELETE FROM SHOPPING_LIST_ITEMS WHERE ID = ? AND LIST_ID = ?", ps -> {
            ps.setBytes(1, Ids.toRaw(id));
            ps.setBytes(2, Ids.toRaw(share.listId()));
        });
        if (n == 0) throw new NotFoundException();
        return Response.noContent().build();
    }

    @DELETE
    @Path("/checked")
    public List<Item> removeChecked() {
        db.update("DELETE FROM SHOPPING_LIST_ITEMS WHERE LIST_ID = ? AND IS_CHECKED = ?", ps -> {
            ps.setBytes(1, Ids.toRaw(share.listId()));
            ps.setBoolean(2, true);
        });
        return items();
    }

    public List<Item> items(UUID list) {
        byte[] me = me();
        return db.query("SELECT i.ID, i.FREE_TEXT, i.NOTE, i.IS_CHECKED, c.NAME_ES, c.ICON, c.SORT_ORDER, i.ESTIMATED_PRICE, i.ADDED_BY_USER_ID, a.DISPLAY_NAME, i.CHECKED_BY_USER_ID, k.DISPLAY_NAME "
                + "FROM SHOPPING_LIST_ITEMS i LEFT JOIN FOODS f ON f.ID = i.FOOD_ID LEFT JOIN USER_PROFILES a ON a.USER_ID = i.ADDED_BY_USER_ID LEFT JOIN USER_PROFILES k ON k.USER_ID = i.CHECKED_BY_USER_ID "
                + "LEFT JOIN FOOD_CATEGORIES c ON c.ID = f.CATEGORY_ID WHERE i.LIST_ID = ? AND i.DELETED_AT IS NULL ORDER BY COALESCE(c.SORT_ORDER, 9999), i.CREATED_AT, i.ID",
                ps -> ps.setBytes(1, Ids.toRaw(list)),
                rs -> new Item(Ids.fromRaw(rs.getBytes(1)), rs.getString(2), rs.getString(3), rs.getBoolean(4), section(rs.getString(5)), icon(rs.getString(6)), order(rs.getInt(7)), rs.getBigDecimal(8),
                        who(me, rs.getBytes(9), rs.getString(10)), who(me, rs.getBytes(11), rs.getString(12))));
    }

    private static String who(byte[] me, byte[] id, String name) { return id == null ? null : java.util.Arrays.equals(me, id) ? "Tú" : ShoppingShare.shown(name); }

    private List<Usual> usual(Swaps.Diet diet, Map<String, Known> known, Map<String, Swaps.Nutrients> per100) {
        String from = "FROM FOOD_LOG_ENTRIES e JOIN FOOD_LOG_ITEMS i ON i.ENTRY_ID = e.ID ";
        String food = "JOIN FOODS f ON f.ID = v.FOOD_ID LEFT JOIN FOOD_CATEGORIES c ON c.ID = f.CATEGORY_ID WHERE e.USER_ID = ? AND e.DELETED_AT IS NULL AND e.EATEN_ON BETWEEN ? AND ?";
        String cols = "SELECT f.ID, f.CANONICAL_NAME, e.EATEN_ON, c.NAME_ES, c.ICON, c.SORT_ORDER ";
        List<Eaten> eaten = new ArrayList<>();
        // Lo registrado suelto y lo que llevaban las recetas registradas.
        for (String join : List.of("JOIN FOOD_VARIANTS v ON v.ID = i.VARIANT_ID ", "JOIN RECIPE_INGREDIENTS g ON g.RECIPE_VERSION_ID = i.RECIPE_VERSION_ID JOIN FOOD_VARIANTS v ON v.ID = g.VARIANT_ID ")) {
            eaten.addAll(db.query(cols + from + join + food, this::period, rs -> new Eaten(rs.getLong(1), rs.getString(2), rs.getObject(3, LocalDate.class),
                    section(rs.getString(4)), icon(rs.getString(5)), order(rs.getInt(6)))));
        }
        Map<String, List<Eaten>> byName = new LinkedHashMap<>();
        for (Eaten e : eaten) byName.computeIfAbsent(Swaps.shopName(e.name()), k -> new ArrayList<>()).add(e);
        List<Usual> out = new ArrayList<>();
        byName.forEach((name, list) -> {
            int n = (int) list.stream().map(Eaten::date).distinct().count();
            if (n < 2) return;
            Set<String> variants = new HashSet<>();
            list.forEach(e -> variants.add(e.name()));
            Alternative alt = n < 3 ? null : Swaps.ALL.stream().filter(s -> variants.contains(s.from())).map(s -> {
                String why = Swaps.reason(s, diet, per100, byName.keySet());
                return why == null ? null : new Alternative(known.get(s.to()).id(), Swaps.shopName(s.to()), why);
            }).filter(java.util.Objects::nonNull).findFirst().orElse(null);
            Eaten e = list.get(0);
            out.add(new Usual(e.foodId(), name, n, e.category(), e.icon(), e.order(), alt));
        });
        return out.stream().sorted(Comparator.comparingInt(Usual::days).reversed().thenComparing(Usual::name)).limit(30).toList();
    }

    /** Solo se opina con al menos tres días apuntados y datos de ese nutriente en el 80 % de la energía. */
    private static Swaps.Diet diet(List<Row> rows, int days) {
        return days < 3 ? new Swaps.Diet(null, null, null) : new Swaps.Diet(density(rows, Row::fiber), density(rows, Row::satFat), density(rows, Row::salt));
    }

    private static Double density(List<Row> rows, java.util.function.Function<Row, Double> nutrient) {
        double all = 0, covered = 0, sum = 0;
        for (Row r : rows) {
            if (r.kcal() == null) continue;
            all += r.kcal();
            if (nutrient.apply(r) == null) continue;
            covered += r.kcal();
            sum += nutrient.apply(r);
        }
        return covered <= 0 || covered < all * 0.8 ? null : sum * 1000 / covered;
    }

    private Map<String, Known> catalog() {
        Set<String> names = new HashSet<>();
        for (Swaps.Swap s : Swaps.ALL) { names.add(s.from()); names.add(s.to()); }
        List<String> list = List.copyOf(names);
        Map<String, Known> out = new HashMap<>();
        db.query("SELECT f.ID, f.CANONICAL_NAME, p.FIBER_G, p.SAT_FAT_G, p.SALT_G FROM FOODS f JOIN FOOD_VARIANTS v ON v.ID = f.DEFAULT_VARIANT_ID JOIN NUTRIENT_PROFILES p ON p.ID = v.CURRENT_PROFILE_ID "
                + "WHERE f.OWNER_USER_ID IS NULL AND f.CANONICAL_NAME IN (" + String.join(",", java.util.Collections.nCopies(list.size(), "?")) + ")", ps -> {
            for (int i = 0; i < list.size(); i++) ps.setString(i + 1, list.get(i));
        }, rs -> out.put(rs.getString(2), new Known(rs.getLong(1), new Swaps.Nutrients(num(rs, 3), num(rs, 4), num(rs, 5)))));
        return out;
    }

    private int setChecked(byte[] id, boolean checked) {
        return db.update("UPDATE SHOPPING_LIST_ITEMS SET IS_CHECKED = ?, CHECKED_BY_USER_ID = ?, CHECKED_AT = ? WHERE ID = ? AND LIST_ID = ?", ps -> {
            ps.setBoolean(1, checked);
            ps.setBytes(2, checked ? me() : null);
            ps.setObject(3, checked ? java.time.OffsetDateTime.now() : null, java.sql.Types.TIMESTAMP_WITH_TIMEZONE);
            ps.setBytes(4, id);
            ps.setBytes(5, Ids.toRaw(share.listId()));
        });
    }

    private byte[] me() { return Ids.toRaw(user.id()); }

    private void period(java.sql.PreparedStatement ps) throws java.sql.SQLException {
        LocalDate to = LocalDate.now().plusDays(1); // el servidor va en UTC: el día de la persona puede ir por delante
        ps.setBytes(1, me());
        ps.setObject(2, to.minusDays(DAYS));
        ps.setObject(3, to);
    }

    private static Double num(java.sql.ResultSet rs, int i) throws java.sql.SQLException { var v = rs.getBigDecimal(i); return v == null ? null : v.doubleValue(); }
    private static String section(String s) { return s == null ? "Otros" : s; }
    private static String icon(String s) { return s == null ? "🛒" : s; }
    private static int order(int n) { return n == 0 ? 9999 : n; }
}
