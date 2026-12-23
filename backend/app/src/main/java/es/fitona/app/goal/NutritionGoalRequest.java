package es.fitona.app.goal;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.math.BigDecimal;

/** Perfil nutricional. Los rangos coinciden con los de la base de datos y con el motor de cálculo. */
public record NutritionGoalRequest(
        @NotNull @Pattern(regexp = "F|M|X") String sex,
        @NotNull @Min(18) @Max(100) Integer ageYears,
        @NotNull @DecimalMin("120") @DecimalMax("230") BigDecimal heightCm,
        @NotNull @DecimalMin("30") @DecimalMax("300") BigDecimal weightKg,
        @DecimalMin("30") @DecimalMax("300") BigDecimal targetWeightKg,
        @NotNull @Pattern(regexp = "LOW|MODERATE|HIGH") String dailyActivity,
        @NotNull @Pattern(regexp = "DESK|ON_FEET|PHYSICAL") String jobType,
        @DecimalMin("0") @DecimalMax("40") BigDecimal sportHoursWeek,
        @Min(0) @Max(7) Integer activeDays,
        @NotNull @Pattern(regexp = "MAINTAIN|DEFICIT") String mode,
        @Min(50) @Max(700) Integer deficitKcal) {

    /** Un día activo cuenta como una hora andando a buen paso: unas 2,5 kcal netas por kg, la mitad que una hora de deporte. */
    static final BigDecimal HOURS_PER_ACTIVE_DAY = new BigDecimal("0.5");

    @jakarta.validation.constraints.AssertTrue(message = "Indica cuántos días te mueves a la semana")
    public boolean isMovementGiven() { return activeDays != null || sportHoursWeek != null; }

    BigDecimal sportHours() { return activeDays == null ? sportHoursWeek : HOURS_PER_ACTIVE_DAY.multiply(BigDecimal.valueOf(activeDays)); }
}
