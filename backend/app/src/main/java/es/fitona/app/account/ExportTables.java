package es.fitona.app.account;

import java.util.List;

/** Tablas con datos de la persona que se exportan tal cual (nombres fijos: nunca vienen de la petición). */
public final class ExportTables {

    public static final List<String> MODULES = List.of(
            "MONEY_ACCOUNTS", "MONEY_TX", "MONEY_RECURRING", "MONEY_BUDGETS", "MONEY_GOALS", "MONEY_GOAL_ENTRIES",
            "HEALTH_DAILY", "HEALTH_SYMPTOMS", "HEALTH_MEDS", "HEALTH_INTAKES", "HEALTH_SLEEP", "HEALTH_MEASURES", "HEALTH_APPTS", "HEALTH_RECORDS", "HEALTH_CYCLE", "HEALTH_CYCLE_DAYS", "HEALTH_SETTINGS",
            "CARE_PRODUCTS", "CARE_ROUTINES", "CARE_ROUTINE_STEPS", "CARE_LOGS", "CARE_LOG_ITEMS", "CARE_SKIN",
            "SPORT_ROUTINES", "SPORT_ROUTINE_ITEMS", "SPORT_SESSIONS", "SPORT_SETS",
            "WORK_PROJECTS", "WORK_TASKS", "WORK_MEETINGS", "WATER_LOGS", "MEAL_FAVORITES", "NUTRITION_MANUAL_TARGETS", "WISHES", "WISH_PRICES", "IDEAS", "READING_IMPORTS", "READING_BOOKS", "USER_CONSENTS");

    private ExportTables() {}
}
