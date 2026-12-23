package es.fitona.app.goal;

import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import es.fitona.app.security.CurrentUser;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import java.util.ArrayList;
import java.util.List;

/**
 * Objetivos diarios de energía y macronutrientes. Automáticos a partir del perfil (energía del motor de Mifflin-St Jeor; proteína 1,6 g/kg,
 * grasa 27 % de la energía, hidratos el resto) y modificables a mano. Nada se sobrescribe sin que la persona lo pida, ni se aceptan valores extremos.
 */
@Path("/api/v1/nutrition/targets")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class NutritionTargetsResource {

    public record Values(Integer kcal, Integer proteinG, Integer carbsG, Integer fatG) {}

    public record Targets(boolean hasProfile, Values auto, Values manual, Values effective, List<String> explanation) {}

    public record Req(@Min(1000) @Max(6000) Integer kcal, @Min(20) @Max(400) Integer proteinG, @Min(0) @Max(1000) Integer carbsG, @Min(10) @Max(400) Integer fatG) {}

    @Inject
    NutritionGoalService goals;

    @Inject
    Db db;

    @Inject
    CurrentUser user;

    @GET
    public Targets get() {
        var profile = goals.get(user.id());
        Values auto = new Values(null, null, null, null);
        List<String> why = new ArrayList<>();
        if (profile != null) {
            int kcal = profile.target().target();
            int protein = (int) Math.round(profile.weightKg().doubleValue() * 1.6);
            int fat = (int) Math.round(kcal * 0.27 / 9);
            int carbs = Math.max(0, (int) Math.round((kcal - 4.0 * protein - 9.0 * fat) / 4));
            auto = new Values(kcal, protein, carbs, fat);
            why.add("Energía: " + kcal + " kcal, calculada con tu perfil (metabolismo basal de Mifflin-St Jeor × actividad" + (profile.target().deficit() > 0 ? ", menos un déficit de " + profile.target().deficit() + " kcal" : "") + ").");
            why.add("Proteínas: 1,6 g por kg de peso (" + profile.weightKg().stripTrailingZeros().toPlainString() + " kg) = " + protein + " g.");
            why.add("Grasas: 27 % de la energía = " + fat + " g. Hidratos: el resto de la energía = " + carbs + " g.");
            why.add("Son valores orientativos para adultos sanos; si tienes una condición médica, consúltalo con un profesional.");
        } else {
            why.add("Rellena «Mi perfil» para calcular un objetivo automático (o escribe el tuyo).");
        }
        Values manual = db.queryOne("SELECT KCAL, PROTEIN_G, CARBS_G, FAT_G FROM NUTRITION_MANUAL_TARGETS WHERE USER_ID = ?", ps -> ps.setBytes(1, Ids.toRaw(user.id())),
                rs -> new Values(i(rs, 1), i(rs, 2), i(rs, 3), i(rs, 4)));
        if (manual == null) manual = new Values(null, null, null, null);
        Values eff = new Values(pick(manual.kcal(), auto.kcal()), pick(manual.proteinG(), auto.proteinG()), pick(manual.carbsG(), auto.carbsG()), pick(manual.fatG(), auto.fatG()));
        if (manual.kcal() != null && manual.kcal() < 1200) why.add("Ojo: un objetivo por debajo de 1.200 kcal conviene hablarlo antes con un profesional sanitario.");
        return new Targets(profile != null, auto, manual, eff, why);
    }

    @PUT
    @Transactional
    public Targets put(@Valid Req r) {
        db.update("DELETE FROM NUTRITION_MANUAL_TARGETS WHERE USER_ID = ?", ps -> ps.setBytes(1, Ids.toRaw(user.id())));
        db.update("INSERT INTO NUTRITION_MANUAL_TARGETS (USER_ID, KCAL, PROTEIN_G, CARBS_G, FAT_G) VALUES (?, ?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(user.id()));
            int k = 2;
            for (Integer v : new Integer[] {r.kcal(), r.proteinG(), r.carbsG(), r.fatG()}) { if (v == null) ps.setNull(k++, java.sql.Types.INTEGER); else ps.setInt(k++, v); }
        });
        return get();
    }

    /** Vuelve al cálculo automático. */
    @DELETE
    public Targets reset() {
        db.update("DELETE FROM NUTRITION_MANUAL_TARGETS WHERE USER_ID = ?", ps -> ps.setBytes(1, Ids.toRaw(user.id())));
        return get();
    }

    private static Integer pick(Integer manual, Integer auto) { return manual != null ? manual : auto; }

    private static Integer i(java.sql.ResultSet rs, int k) throws java.sql.SQLException {
        int v = rs.getInt(k);
        return rs.wasNull() ? null : v;
    }
}
