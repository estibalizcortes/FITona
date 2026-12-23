package es.fitona.app.account;

import es.fitona.app.api.DiaryDto;
import es.fitona.app.api.FoodDto;
import es.fitona.app.api.RecipeDto;
import es.fitona.app.catalog.FoodService;
import es.fitona.app.goal.NutritionGoalService;
import es.fitona.app.work.WorkEntryRepository;
import es.fitona.app.diary.DiaryRepository;
import es.fitona.app.diary.DiaryService;
import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import es.fitona.app.recipes.RecipeService;
import es.fitona.app.security.CurrentUser;
import es.fitona.app.shopping.ShoppingShare;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/** Derechos RGPD: portabilidad (exportar) y supresión de cuenta. */
@Path("/api/v1/me")
@Produces(MediaType.APPLICATION_JSON)
public class AccountResource {

    @Inject
    CurrentUser user;

    @Inject
    es.fitona.app.prefs.PreferencesResource prefs;

    @Inject
    FoodService foods;

    @Inject
    RecipeService recipes;

    @Inject
    DiaryService diary;

    @Inject
    DiaryRepository diaryRepo;

    @Inject
    NutritionGoalService goals;

    @Inject
    WorkEntryRepository work;

    @Inject
    es.fitona.app.personal.PersonalEntryResource personal;

    @Inject
    es.fitona.app.atlas.TravelResource travel;

    @Inject
    es.fitona.app.atlas.HabitResource habits;

    @Inject
    es.fitona.app.shopping.ShoppingResource shopping;

    @Inject
    Db db;

    @GET
    @Path("/export")
    public Map<String, Object> export() {
        UUID u = user.id();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("exportedAt", OffsetDateTime.now().toString());
        out.put("format", "fitona-export-v1");
        List<FoodDto> mine = foods.listOwn(u);
        out.put("foods", mine);
        List<RecipeDto> rs = new ArrayList<>();
        for (RecipeDto.Summary s : recipes.list(u)) rs.add(recipes.get(u, s.id()));
        out.put("recipes", rs);
        List<DiaryDto.EntryDto> entries = new ArrayList<>();
        for (UUID id : diaryRepo.allEntryIds(u)) entries.add(diary.get(u, id));
        out.put("diaryEntries", entries);
        out.put("nutritionProfile", goals.get(u));
        out.put("workEntries", work.all(u));
        out.put("personalEntries", personal.all(u));
        out.put("travel", travel.all(u));
        out.put("habits", habits.all(u, java.time.LocalDate.of(2000, 1, 1), java.time.LocalDate.of(2100, 1, 1)));
        out.put("shoppingList", shopping.items(u));
        out.put("preferences", prefs.get());
        out.put("name", db.queryOne("SELECT DISPLAY_NAME FROM USER_PROFILES WHERE USER_ID = ?", ps -> ps.setBytes(1, Ids.toRaw(u)), r -> r.getString(1)));
        out.put("email", db.queryOne("SELECT EMAIL_NORM FROM USER_CREDENTIALS WHERE USER_ID = ?", ps -> ps.setBytes(1, Ids.toRaw(u)), r -> r.getString(1)));
        Map<String, Object> tables = new LinkedHashMap<>();
        for (String t : ExportTables.MODULES) tables.put(t.toLowerCase(Locale.ROOT), db.query("SELECT * FROM " + t + " WHERE USER_ID = ?", ps -> ps.setBytes(1, Ids.toRaw(u)), AccountResource::row));
        out.put("modules", tables);
        return out;
    }

    /** Fila tal cual, con los identificadores y las fechas legibles y sin repetir de quién es. */
    private static Map<String, Object> row(ResultSet rs) throws SQLException {
        ResultSetMetaData md = rs.getMetaData();
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 1; i <= md.getColumnCount(); i++) {
            String name = md.getColumnLabel(i).toLowerCase(Locale.ROOT);
            if (name.equals("user_id")) continue;
            String type = md.getColumnTypeName(i).toUpperCase(Locale.ROOT);
            Object v;
            if (type.equals("BYTEA") || type.equals("RAW")) { byte[] raw = rs.getBytes(i); v = raw == null ? null : Ids.fromRaw(raw); }
            else if (type.equals("DATE")) v = rs.getObject(i, LocalDate.class);
            else if (type.startsWith("TIMESTAMP")) { var ts = rs.getTimestamp(i); v = ts == null ? null : ts.toInstant(); }
            else { v = rs.getObject(i); if (!(v instanceof Number) && !(v instanceof Boolean)) v = rs.getString(i); }
            m.put(name, v);
        }
        return m;
    }

    /** Borra la cuenta y TODOS sus datos personales. Irreversible. */
    @DELETE
    @Transactional
    public Response deleteAccount() {
        byte[] id = Ids.toRaw(user.id());
        // Orden obligado por las claves foráneas: recetas -> alimentos -> perfiles -> persona.
        db.update("UPDATE RECIPES SET CURRENT_VERSION_ID = NULL WHERE OWNER_USER_ID = ?", ps -> ps.setBytes(1, id));
        db.update("DELETE FROM RECIPES WHERE OWNER_USER_ID = ?", ps -> ps.setBytes(1, id));
        List<Long> profiles = db.query("SELECT v.CURRENT_PROFILE_ID FROM FOOD_VARIANTS v JOIN FOODS f ON f.ID = v.FOOD_ID "
                + "WHERE f.OWNER_USER_ID = ? AND v.CURRENT_PROFILE_ID IS NOT NULL", ps -> ps.setBytes(1, id),
                rs -> rs.getLong(1));
        db.update("UPDATE FOODS SET DEFAULT_VARIANT_ID = NULL WHERE OWNER_USER_ID = ?", ps -> ps.setBytes(1, id));
        db.update("DELETE FROM USER_FOOD_USAGE WHERE USER_ID = ?", ps -> ps.setBytes(1, id));
        db.update("DELETE FROM FOODS WHERE OWNER_USER_ID = ?", ps -> ps.setBytes(1, id));
        for (Long p : profiles) db.update("DELETE FROM NUTRIENT_PROFILES WHERE ID = ?", ps -> ps.setLong(1, p));
        // La lista compartida sigue para el resto de la familia; si no hay nadie más, se borra con la cuenta.
        db.update("DELETE FROM HOUSEHOLDS WHERE CREATED_BY_USER_ID = ? AND NOT EXISTS (SELECT 1 FROM HOUSEHOLD_MEMBERS m WHERE m.HOUSEHOLD_ID = HOUSEHOLDS.ID AND m.USER_ID <> ?)", ps -> {
            ps.setBytes(1, id);
            ps.setBytes(2, id);
        });
        db.update("DELETE FROM APP_USERS WHERE ID = ?", ps -> ps.setBytes(1, id));
        ShoppingShare.dropOrphans(db);
        return Response.noContent().build();
    }
}
