package es.fitona.app.diary;

import es.fitona.app.api.DiaryEntryRequest;
import es.fitona.app.api.ItemRequest;
import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import es.fitona.app.security.CurrentUser;
import jakarta.inject.Inject;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.NotFoundException;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

/** Comidas recientes para repetirlas y estadísticas por día. Todo del usuario autenticado; sin IA. */
@Path("/api/v1/meals")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class MealsResource {

    public record Recent(UUID id, LocalDate date, String mealSlot, String summary) {}

    public record RepeatRequest(@NotNull LocalDate date,
                                @NotNull @Pattern(regexp = "BREAKFAST|MID_MORNING|LUNCH|AFTERNOON_SNACK|DINNER") String mealSlot) {}

    /** Solo salen los días CON registros: un día ausente es «sin registro», no «0 kcal». {@code incompleteItems} = elementos sin energía. */
    public record Day(LocalDate date, int entries, BigDecimal kcal, BigDecimal proteinG, BigDecimal carbsG, BigDecimal fatG,
                      BigDecimal fiberG, int incompleteItems) {}

    public record Stats(LocalDate from, LocalDate to, List<Day> days, BigDecimal avgKcal) {}

    @Inject
    DiaryService service;

    @Inject
    DiaryRepository repo;

    @Inject
    Db db;

    @Inject
    CurrentUser user;

    @GET
    @Path("/recent")
    public List<Recent> recent() {
        List<DiaryRepository.StoredEntry> entries = db.query("SELECT ID, EATEN_ON, MEAL_SLOT, NOTE FROM FOOD_LOG_ENTRIES WHERE USER_ID = ? "
                + "AND DELETED_AT IS NULL AND MEAL_SLOT <> 'OTHER' ORDER BY EATEN_ON DESC, CREATED_AT DESC FETCH FIRST 40 ROWS ONLY",
                ps -> ps.setBytes(1, Ids.toRaw(user.id())),
                rs -> new DiaryRepository.StoredEntry(Ids.fromRaw(rs.getBytes(1)), rs.getObject(2, LocalDate.class), rs.getString(3), rs.getString(4)));
        var items = repo.items(entries.stream().map(DiaryRepository.StoredEntry::id).toList());
        LinkedHashSet<String> seen = new LinkedHashSet<>();
        List<Recent> out = new ArrayList<>();
        for (var e : entries) {
            String summary = items.stream().filter(i -> i.entryId().equals(e.id())).map(DiaryRepository.StoredItem::displayName)
                    .collect(Collectors.joining(", "));
            if (summary.isBlank() || !seen.add(e.slot() + "|" + summary)) continue;
            out.add(new Recent(e.id(), e.date(), e.slot(), summary));
            if (out.size() == 8) break;
        }
        return out;
    }

    /** Copia una comida anterior en otra fecha/franja. Los alimentos y recetas se recalculan con el catálogo actual. */
    @POST
    @Path("/{id}/repeat")
    public DiaryDtoHolder repeat(@PathParam("id") UUID id, @Valid RepeatRequest req) {
        if (repo.entry(user.id(), id) == null) throw new NotFoundException();
        List<ItemRequest> items = itemsOf(id);
        if (items.isEmpty()) throw new IllegalArgumentException("Esa comida no tiene nada que repetir.");
        Integer total = db.queryOne("SELECT COUNT(*) FROM FOOD_LOG_ITEMS WHERE ENTRY_ID = ?", ps -> ps.setBytes(1, Ids.toRaw(id)), rs -> rs.getInt(1));
        if (total != null && total > items.size()) throw new IllegalArgumentException("Esa comida incluye algo que ya no está en tu catálogo: regístrala de nuevo para que las cifras sean correctas.");
        return new DiaryDtoHolder(service.create(user.id(), new DiaryEntryRequest(null, req.date(), req.mealSlot(), null, items)).id());
    }

    public record DiaryDtoHolder(UUID id) {}

    public record Favorite(UUID id, String name, String mealSlot, List<ItemRequest> items) {}

    public record FavReq(@NotNull UUID entryId, @jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Size(max = 80) String name) {}

    @Inject
    com.fasterxml.jackson.databind.ObjectMapper mapper;

    /** Comidas favoritas: se guardan los elementos pedidos (no los nutrientes), así que se recalculan con el catálogo vigente. */
    @GET
    @Path("/favorites")
    public List<Favorite> favorites() {
        return db.query("SELECT ID, NAME, MEAL_SLOT, ITEMS FROM MEAL_FAVORITES WHERE USER_ID = ? ORDER BY NAME", ps -> ps.setBytes(1, Ids.toRaw(user.id())), rs -> {
            try {
                return new Favorite(Ids.fromRaw(rs.getBytes(1)), rs.getString(2), rs.getString(3), mapper.readValue(rs.getString(4), new com.fasterxml.jackson.core.type.TypeReference<List<ItemRequest>>() {}));
            } catch (java.io.IOException e) {
                throw new java.sql.SQLException("Favorito ilegible", e);
            }
        });
    }

    @POST
    @Path("/favorites")
    public jakarta.ws.rs.core.Response addFavorite(@Valid FavReq r) throws java.io.IOException {
        var e = repo.entry(user.id(), r.entryId());
        if (e == null) throw new NotFoundException();
        List<ItemRequest> items = itemsOf(r.entryId());
        if (items.isEmpty()) throw new IllegalArgumentException("Esa comida no tiene nada que guardar.");
        String json = mapper.writeValueAsString(items);
        if (json.length() > 3900) throw new IllegalArgumentException("La comida es demasiado grande para guardarla como favorita.");
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO MEAL_FAVORITES (ID, USER_ID, NAME, MEAL_SLOT, ITEMS) VALUES (?, ?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(id)); ps.setBytes(2, Ids.toRaw(user.id())); ps.setString(3, r.name().strip()); ps.setString(4, e.slot()); ps.setString(5, json);
        });
        return jakarta.ws.rs.core.Response.status(201).entity(favorites().stream().filter(f -> f.id().equals(id)).findFirst().orElseThrow()).build();
    }

    @POST
    @Path("/favorites/{id}/log")
    public DiaryDtoHolder logFavorite(@PathParam("id") UUID id, @Valid RepeatRequest req) {
        Favorite f = favorites().stream().filter(x -> x.id().equals(id)).findFirst().orElseThrow(NotFoundException::new);
        return new DiaryDtoHolder(service.create(user.id(), new DiaryEntryRequest(null, req.date(), req.mealSlot(), null, f.items())).id());
    }

    @jakarta.ws.rs.DELETE
    @Path("/favorites/{id}")
    public jakarta.ws.rs.core.Response deleteFavorite(@PathParam("id") UUID id) {
        int n = db.update("DELETE FROM MEAL_FAVORITES WHERE ID = ? AND USER_ID = ?", ps -> { ps.setBytes(1, Ids.toRaw(id)); ps.setBytes(2, Ids.toRaw(user.id())); });
        if (n == 0) throw new NotFoundException();
        return jakarta.ws.rs.core.Response.noContent().build();
    }

    private List<ItemRequest> itemsOf(UUID id) {
        return db.query("SELECT i.ITEM_KIND, i.VARIANT_ID, i.QUANTITY, i.UNIT_CODE, i.DISPLAY_NAME, i.SERVINGS, v.RECIPE_ID "
                + "FROM FOOD_LOG_ITEMS i LEFT JOIN RECIPE_VERSIONS v ON v.ID = i.RECIPE_VERSION_ID WHERE i.ENTRY_ID = ? ORDER BY i.SORT_ORDER",
                ps -> ps.setBytes(1, Ids.toRaw(id)), rs -> {
                    String kind = rs.getString(1);
                    if ("FOOD".equals(kind) && rs.getObject(2) != null) {
                        return new ItemRequest(rs.getLong(2), null, rs.getBigDecimal(3), rs.getString(4), null, null);
                    }
                    if ("RECIPE".equals(kind) && rs.getBytes(7) != null) {
                        return new ItemRequest(null, Ids.fromRaw(rs.getBytes(7)), null, null, rs.getBigDecimal(6), null);
                    }
                    return "FREE_TEXT".equals(kind) ? new ItemRequest(null, null, null, null, null, rs.getString(5)) : null;
                }).stream().filter(java.util.Objects::nonNull).toList();
    }

    /** Elemento de una comida guardada, con lo necesario para volver a pedirlo al motor. */
    public record EditItem(String kind, String name, Long variantId, UUID recipeId, BigDecimal quantity, String unitCode, BigDecimal servings) {}

    public record Editable(UUID id, LocalDate date, String mealSlot, List<EditItem> items) {}

    public record ReplaceRequest(@NotNull LocalDate date,
                                 @NotNull @Pattern(regexp = "BREAKFAST|MID_MORNING|LUNCH|AFTERNOON_SNACK|DINNER|OTHER") String mealSlot,
                                 @jakarta.validation.constraints.NotEmpty @jakarta.validation.constraints.Size(max = 50) @Valid List<ItemRequest> items) {}

    @GET
    @Path("/{id}")
    public Editable editable(@PathParam("id") UUID id) {
        var e = repo.entry(user.id(), id);
        if (e == null) throw new NotFoundException();
        List<EditItem> items = db.query("SELECT i.ITEM_KIND, i.DISPLAY_NAME, i.VARIANT_ID, v.RECIPE_ID, i.QUANTITY, i.UNIT_CODE, i.SERVINGS "
                + "FROM FOOD_LOG_ITEMS i LEFT JOIN RECIPE_VERSIONS v ON v.ID = i.RECIPE_VERSION_ID WHERE i.ENTRY_ID = ? ORDER BY i.SORT_ORDER",
                ps -> ps.setBytes(1, Ids.toRaw(id)), rs -> new EditItem(rs.getString(1), rs.getString(2),
                        rs.getObject(3) == null ? null : rs.getLong(3), rs.getBytes(4) == null ? null : Ids.fromRaw(rs.getBytes(4)),
                        rs.getBigDecimal(5), rs.getString(6), rs.getBigDecimal(7)));
        return new Editable(e.id(), e.date(), e.slot(), items);
    }

    /** Sustituye una comida por su versión corregida (se crea la nueva y, solo si todo va bien, se borra la anterior). */
    @PUT
    @Path("/{id}")
    @Transactional
    public DiaryDtoHolder replace(@PathParam("id") UUID id, @Valid ReplaceRequest req) {
        if (repo.entry(user.id(), id) == null) throw new NotFoundException();
        UUID fresh = service.create(user.id(), new DiaryEntryRequest(null, req.date(), req.mealSlot(), null, req.items())).id();
        service.delete(user.id(), id);
        return new DiaryDtoHolder(fresh);
    }

    @GET
    @Path("/stats")
    public Stats stats(@QueryParam("from") String from, @QueryParam("to") String to) {
        LocalDate f;
        LocalDate t;
        try {
            t = to == null || to.isBlank() ? LocalDate.now() : LocalDate.parse(to);
            f = from == null || from.isBlank() ? t.minusDays(6) : LocalDate.parse(from);
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("Fecha no válida (use AAAA-MM-DD).");
        }
        if (f.isAfter(t) || f.plusDays(92).isBefore(t)) throw new IllegalArgumentException("El intervalo debe ir de 1 a 93 días.");
        List<Day> days = db.query("SELECT e.EATEN_ON, COUNT(DISTINCT e.ID), SUM(i.ENERGY_KCAL), SUM(i.PROTEIN_G), SUM(i.CARBS_G), SUM(i.FAT_G), "
                + "SUM(i.FIBER_G), SUM(CASE WHEN i.ENERGY_KCAL IS NULL THEN 1 ELSE 0 END) FROM FOOD_LOG_ENTRIES e "
                + "JOIN FOOD_LOG_ITEMS i ON i.ENTRY_ID = e.ID WHERE e.USER_ID = ? AND e.EATEN_ON BETWEEN ? AND ? AND e.DELETED_AT IS NULL "
                + "GROUP BY e.EATEN_ON ORDER BY e.EATEN_ON", ps -> {
                    ps.setBytes(1, Ids.toRaw(user.id()));
                    ps.setObject(2, f);
                    ps.setObject(3, t);
                }, rs -> new Day(rs.getObject(1, LocalDate.class), rs.getInt(2), rs.getBigDecimal(3), rs.getBigDecimal(4),
                        rs.getBigDecimal(5), rs.getBigDecimal(6), rs.getBigDecimal(7), rs.getInt(8)));
        var known = days.stream().filter(d -> d.kcal() != null).toList();
        BigDecimal avg = known.isEmpty() ? null : known.stream().map(Day::kcal).reduce(BigDecimal.ZERO, BigDecimal::add)
                .divide(BigDecimal.valueOf(known.size()), 0, java.math.RoundingMode.HALF_UP);
        return new Stats(f, t, days, avg);
    }
}
