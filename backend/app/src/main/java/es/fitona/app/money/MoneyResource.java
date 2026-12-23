package es.fitona.app.money;

import es.fitona.app.infra.Db;
import es.fitona.app.infra.Ids;
import es.fitona.app.security.CurrentUser;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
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
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Economía manual: cuentas, movimientos, presupuestos, pagos periódicos y objetivos de ahorro. Todo se calcula aquí (sin IA) con
 * BigDecimal a 2 decimales. Distingue saldo disponible (todo lo registrado), balance del mes (ingresos − gastos) y aportaciones a
 * objetivos (que no son gastos). Las transferencias entre cuentas propias no cuentan como ingreso ni gasto.
 */
@Path("/api/v1/money")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class MoneyResource {

    private static final BigDecimal MAX = new BigDecimal("9999999.99");

    public record Account(UUID id, String name, BigDecimal openingBalance, BigDecimal balance, boolean archived, boolean separate) {}

    public record AccountReq(@NotBlank @Size(max = 60) String name, @DecimalMin("-9999999.99") @DecimalMax("9999999.99") BigDecimal openingBalance,
                             Boolean archived, Boolean separate) {}

    public record Tx(UUID id, LocalDate date, String kind, BigDecimal amount, String category, String title, String note, UUID accountId,
                     UUID toAccountId, boolean fixed, UUID recurringId) {}

    public record TxReq(@NotNull LocalDate date, @NotNull @Pattern(regexp = "EXPENSE|INCOME|TRANSFER") String kind,
                        @NotNull @DecimalMin("0.01") @DecimalMax("9999999.99") BigDecimal amount, @NotBlank @Size(max = 40) String category,
                        @NotBlank @Size(max = 120) String title, @Size(max = 500) String note, UUID accountId, UUID toAccountId, Boolean fixed) {}

    public record CatAmount(String category, BigDecimal amount) {}

    public record BudgetLine(String category, BigDecimal budget, BigDecimal spent) {}

    public record Summary(String month, BigDecimal income, BigDecimal expense, BigDecimal balance, BigDecimal fixedExpense,
                          BigDecimal variableExpense, BigDecimal prevIncome, BigDecimal prevExpense, BigDecimal available,
                          BigDecimal savedInGoals, List<CatAmount> byCategory, List<BudgetLine> budgets, List<Recurring> upcoming) {}

    public record MonthPoint(String month, BigDecimal income, BigDecimal expense, BigDecimal saving, BigDecimal balanceEnd) {}

    public record DayPoint(LocalDate date, BigDecimal cumulative) {}

    public record Series(List<MonthPoint> months, List<DayPoint> days) {}

    public record BudgetReq(@NotNull @Pattern(regexp = "\\d{4}-\\d{2}") String month, @Size(max = 40) String category,
                            @NotNull @DecimalMin("0") @DecimalMax("9999999.99") BigDecimal amount) {}

    public record CopyReq(@NotNull @Pattern(regexp = "\\d{4}-\\d{2}") String from, @NotNull @Pattern(regexp = "\\d{4}-\\d{2}") String to) {}

    public record Recurring(UUID id, String title, String kind, BigDecimal amount, String category, String period, LocalDate nextDate,
                            boolean active, UUID accountId, BigDecimal monthlyEquivalent) {}

    public record RecurringReq(@NotBlank @Size(max = 120) String title, @NotNull @Pattern(regexp = "EXPENSE|INCOME") String kind,
                               @NotNull @DecimalMin("0.01") @DecimalMax("9999999.99") BigDecimal amount, @NotBlank @Size(max = 40) String category,
                               @NotNull @Pattern(regexp = "WEEKLY|MONTHLY|YEARLY") String period, @NotNull LocalDate nextDate, Boolean active,
                               UUID accountId) {}

    public record Goal(UUID id, String name, BigDecimal target, LocalDate dueDate, BigDecimal saved, BigDecimal remaining, int percent) {}

    public record GoalReq(@NotBlank @Size(max = 80) String name, @NotNull @DecimalMin("0.01") @DecimalMax("9999999.99") BigDecimal target, LocalDate dueDate) {}

    public record Contribution(@NotNull @DecimalMin("-9999999.99") @DecimalMax("9999999.99") BigDecimal amount, LocalDate date) {}

    @Inject
    Db db;

    @Inject
    CurrentUser user;

    // ---------------- cuentas ----------------

    @GET
    @Path("/accounts")
    public List<Account> accounts() {
        return db.query("SELECT a.ID, a.NAME, a.OPENING_BALANCE, a.ARCHIVED, a.SEPARATE, a.OPENING_BALANCE"
                + " + COALESCE((SELECT SUM(AMOUNT) FROM MONEY_TX WHERE ACCOUNT_ID = a.ID AND KIND = 'INCOME'), 0)"
                + " - COALESCE((SELECT SUM(AMOUNT) FROM MONEY_TX WHERE ACCOUNT_ID = a.ID AND KIND IN ('EXPENSE','TRANSFER')), 0)"
                + " + COALESCE((SELECT SUM(AMOUNT) FROM MONEY_TX WHERE TO_ACCOUNT_ID = a.ID AND KIND = 'TRANSFER'), 0)"
                + " FROM MONEY_ACCOUNTS a WHERE a.USER_ID = ? ORDER BY a.ARCHIVED, a.CREATED_AT", uid(),
                rs -> new Account(Ids.fromRaw(rs.getBytes(1)), rs.getString(2), money(rs.getBigDecimal(3)), money(rs.getBigDecimal(6)), rs.getInt(4) == 1, rs.getInt(5) == 1));
    }

    @POST
    @Path("/accounts")
    public Response createAccount(@Valid AccountReq r) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO MONEY_ACCOUNTS (ID, USER_ID, NAME, OPENING_BALANCE, SEPARATE) VALUES (?, ?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(id));
            ps.setBytes(2, Ids.toRaw(user.id()));
            ps.setString(3, r.name().strip());
            ps.setBigDecimal(4, money(r.openingBalance()));
            ps.setInt(5, Boolean.TRUE.equals(r.separate()) ? 1 : 0);
        });
        return Response.status(201).entity(accounts().stream().filter(a -> a.id().equals(id)).findFirst().orElseThrow()).build();
    }

    @PUT
    @Path("/accounts/{id}")
    public Account updateAccount(@PathParam("id") UUID id, @Valid AccountReq r) {
        int n = db.update("UPDATE MONEY_ACCOUNTS SET NAME = ?, OPENING_BALANCE = ?, ARCHIVED = ?, SEPARATE = ? WHERE ID = ? AND USER_ID = ?", ps -> {
            ps.setString(1, r.name().strip());
            ps.setBigDecimal(2, money(r.openingBalance()));
            ps.setInt(3, Boolean.TRUE.equals(r.archived()) ? 1 : 0);
            ps.setInt(4, Boolean.TRUE.equals(r.separate()) ? 1 : 0);
            ps.setBytes(5, Ids.toRaw(id));
            ps.setBytes(6, Ids.toRaw(user.id()));
        });
        if (n == 0) throw new NotFoundException();
        return accounts().stream().filter(a -> a.id().equals(id)).findFirst().orElseThrow();
    }

    // ---------------- movimientos ----------------

    @GET
    @Path("/tx")
    public List<Tx> list(@QueryParam("month") String month, @QueryParam("from") String from, @QueryParam("to") String to,
                         @QueryParam("category") String category, @QueryParam("kind") String kind, @QueryParam("account") UUID account,
                         @QueryParam("q") String q) {
        return find(month, from, to, category, kind, account, q, " FETCH FIRST 1000 ROWS ONLY");
    }

    private List<Tx> find(String month, String from, String to, String category, String kind, UUID account, String q, String limit) {
        LocalDate[] range = range(month, from, to);
        StringBuilder sql = new StringBuilder("SELECT ID, TX_DATE, KIND, AMOUNT, CATEGORY, TITLE, NOTE, ACCOUNT_ID, TO_ACCOUNT_ID, FIXED, RECURRING_ID "
                + "FROM MONEY_TX WHERE USER_ID = ? AND TX_DATE >= ? AND TX_DATE < ?");
        List<Object> args = new ArrayList<>(List.of(user.id(), range[0], range[1]));
        if (category != null && !category.isBlank()) { sql.append(" AND CATEGORY = ?"); args.add(category); }
        if (kind != null && kind.matches("EXPENSE|INCOME|TRANSFER")) { sql.append(" AND KIND = ?"); args.add(kind); }
        if (account != null) { sql.append(" AND (ACCOUNT_ID = ? OR TO_ACCOUNT_ID = ?)"); args.add(account); args.add(account); }
        if (q != null && !q.isBlank()) { sql.append(" AND LOWER(TITLE) LIKE ?"); args.add("%" + q.strip().toLowerCase().replace("%", "") + "%"); }
        sql.append(" ORDER BY TX_DATE DESC, CREATED_AT DESC").append(limit);
        return db.query(sql.toString(), ps -> bindAll(ps, args), MoneyResource::tx);
    }

    @POST
    @Path("/tx")
    @Transactional
    public Response create(@Valid TxReq r) {
        check(r);
        UUID id = UUID.randomUUID();
        insertTx(id, r, null);
        return Response.status(201).entity(one(id)).build();
    }

    @PUT
    @Path("/tx/{id}")
    public Tx update(@PathParam("id") UUID id, @Valid TxReq r) {
        check(r);
        int n = db.update("UPDATE MONEY_TX SET TX_DATE = ?, KIND = ?, AMOUNT = ?, CATEGORY = ?, TITLE = ?, NOTE = ?, ACCOUNT_ID = ?, TO_ACCOUNT_ID = ?, FIXED = ? "
                + "WHERE ID = ? AND USER_ID = ?", ps -> {
            ps.setObject(1, r.date());
            ps.setString(2, r.kind());
            ps.setBigDecimal(3, money(r.amount()));
            ps.setString(4, r.category().strip());
            ps.setString(5, r.title().strip());
            ps.setString(6, r.note());
            ps.setBytes(7, r.accountId() == null ? null : Ids.toRaw(r.accountId()));
            ps.setBytes(8, r.toAccountId() == null || !"TRANSFER".equals(r.kind()) ? null : Ids.toRaw(r.toAccountId()));
            ps.setInt(9, Boolean.TRUE.equals(r.fixed()) ? 1 : 0);
            ps.setBytes(10, Ids.toRaw(id));
            ps.setBytes(11, Ids.toRaw(user.id()));
        });
        if (n == 0) throw new NotFoundException();
        return one(id);
    }

    @DELETE
    @Path("/tx/{id}")
    public Response delete(@PathParam("id") UUID id) {
        int n = db.update("DELETE FROM MONEY_TX WHERE ID = ? AND USER_ID = ?", ps -> {
            ps.setBytes(1, Ids.toRaw(id));
            ps.setBytes(2, Ids.toRaw(user.id()));
        });
        if (n == 0) throw new NotFoundException();
        return Response.noContent().build();
    }

    @POST
    @Path("/tx/{id}/duplicate")
    @Transactional
    public Response duplicate(@PathParam("id") UUID id) {
        Tx t = one(id);
        UUID copy = UUID.randomUUID();
        insertTx(copy, new TxReq(LocalDate.now(), t.kind(), t.amount(), t.category(), t.title(), t.note(), t.accountId(), t.toAccountId(), t.fixed()), null);
        return Response.status(201).entity(one(copy)).build();
    }

    // ---------------- resumen y gráficas ----------------

    @GET
    @Path("/summary")
    public Summary summary(@QueryParam("month") String month) {
        YearMonth ym = ym(month);
        LocalDate a = ym.atDay(1);
        LocalDate b = ym.plusMonths(1).atDay(1);
        BigDecimal income = sum("INCOME", a, b, null);
        BigDecimal expense = sum("EXPENSE", a, b, null);
        BigDecimal fixed = sum("EXPENSE", a, b, 1);
        BigDecimal prevIncome = sum("INCOME", a.minusMonths(1), a, null);
        BigDecimal prevExpense = sum("EXPENSE", a.minusMonths(1), a, null);
        BigDecimal opening = one("SELECT COALESCE(SUM(OPENING_BALANCE), 0) FROM MONEY_ACCOUNTS WHERE USER_ID = ?", uid());
        BigDecimal allIncome = sum("INCOME", LocalDate.of(1900, 1, 1), LocalDate.of(3000, 1, 1), null);
        BigDecimal allExpense = sum("EXPENSE", LocalDate.of(1900, 1, 1), LocalDate.of(3000, 1, 1), null);
        BigDecimal goals = one("SELECT COALESCE(SUM(AMOUNT), 0) FROM MONEY_GOAL_ENTRIES WHERE USER_ID = ?", uid());
        List<CatAmount> byCat = db.query("SELECT CATEGORY, SUM(AMOUNT) FROM MONEY_TX WHERE USER_ID = ? AND KIND = 'EXPENSE' AND TX_DATE >= ? AND TX_DATE < ? "
                + "GROUP BY CATEGORY ORDER BY SUM(AMOUNT) DESC", ps -> bindAll(ps, List.of(user.id(), a, b)),
                rs -> new CatAmount(rs.getString(1), money(rs.getBigDecimal(2))));
        List<BudgetLine> budgets = db.query("SELECT CATEGORY, AMOUNT FROM MONEY_BUDGETS WHERE USER_ID = ? AND MONTH_START = ? ORDER BY CATEGORY", ps -> bindAll(ps, List.of(user.id(), a)),
                rs -> {
                    String c = rs.getString(1);
                    BigDecimal spent = c == null ? expense : byCat.stream().filter(x -> x.category().equals(c)).map(CatAmount::amount).findFirst().orElse(BigDecimal.ZERO);
                    return new BudgetLine(c, money(rs.getBigDecimal(2)), spent);
                });
        List<Recurring> upcoming = recurring().stream().filter(r -> r.active() && !r.nextDate().isAfter(LocalDate.now().plusDays(30))).toList();
        return new Summary(ym.toString(), income, expense, income.subtract(expense), fixed, expense.subtract(fixed), prevIncome, prevExpense,
                opening.add(allIncome).subtract(allExpense), goals, byCat, budgets, upcoming);
    }

    @GET
    @Path("/series")
    public Series series(@QueryParam("month") String month, @QueryParam("months") Integer months) {
        YearMonth end = ym(month);
        int n = months == null ? 6 : Math.max(1, Math.min(months, 24));
        BigDecimal running = one("SELECT COALESCE(SUM(OPENING_BALANCE), 0) FROM MONEY_ACCOUNTS WHERE USER_ID = ?", uid())
                .add(sum("INCOME", LocalDate.of(1900, 1, 1), end.minusMonths(n - 1).atDay(1), null))
                .subtract(sum("EXPENSE", LocalDate.of(1900, 1, 1), end.minusMonths(n - 1).atDay(1), null));
        List<MonthPoint> pts = new ArrayList<>();
        for (int i = n - 1; i >= 0; i--) {
            YearMonth m = end.minusMonths(i);
            BigDecimal inc = sum("INCOME", m.atDay(1), m.plusMonths(1).atDay(1), null);
            BigDecimal exp = sum("EXPENSE", m.atDay(1), m.plusMonths(1).atDay(1), null);
            running = running.add(inc).subtract(exp);
            pts.add(new MonthPoint(m.toString(), inc, exp, inc.subtract(exp), running));
        }
        List<DayPoint> days = new ArrayList<>();
        var perDay = db.query("SELECT TX_DATE, SUM(AMOUNT) FROM MONEY_TX WHERE USER_ID = ? AND KIND = 'EXPENSE' AND TX_DATE >= ? AND TX_DATE < ? GROUP BY TX_DATE",
                ps -> bindAll(ps, List.of(user.id(), end.atDay(1), end.plusMonths(1).atDay(1))), rs -> new DayPoint(rs.getObject(1, LocalDate.class), money(rs.getBigDecimal(2))));
        BigDecimal cum = BigDecimal.ZERO;
        int last = end.equals(YearMonth.now()) ? LocalDate.now().getDayOfMonth() : end.lengthOfMonth();
        for (int d = 1; d <= last; d++) {
            LocalDate day = end.atDay(d);
            cum = cum.add(perDay.stream().filter(p -> p.date().equals(day)).map(DayPoint::cumulative).findFirst().orElse(BigDecimal.ZERO));
            days.add(new DayPoint(day, cum));
        }
        return new Series(pts, days);
    }

    // ---------------- presupuestos ----------------

    @PUT
    @Path("/budgets")
    @Transactional
    public Summary setBudget(@Valid BudgetReq r) {
        LocalDate m = ym(r.month()).atDay(1);
        String cat = r.category() == null || r.category().isBlank() ? null : r.category().strip();
        int n = db.update("UPDATE MONEY_BUDGETS SET AMOUNT = ? WHERE USER_ID = ? AND MONTH_START = ? AND " + (cat == null ? "CATEGORY IS NULL" : "CATEGORY = ?"), ps -> {
            ps.setBigDecimal(1, money(r.amount()));
            ps.setBytes(2, Ids.toRaw(user.id()));
            ps.setObject(3, m);
            if (cat != null) ps.setString(4, cat);
        });
        if (n == 0) db.update("INSERT INTO MONEY_BUDGETS (USER_ID, MONTH_START, CATEGORY, AMOUNT) VALUES (?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(user.id()));
            ps.setObject(2, m);
            ps.setString(3, cat);
            ps.setBigDecimal(4, money(r.amount()));
        });
        return summary(r.month());
    }

    /** Reutiliza los presupuestos de otro mes; los que ya existan en el mes destino no se tocan. */
    @POST
    @Path("/budgets/copy")
    @Transactional
    public Summary copyBudgets(@Valid CopyReq r) {
        LocalDate from = ym(r.from()).atDay(1);
        LocalDate to = ym(r.to()).atDay(1);
        db.update("INSERT INTO MONEY_BUDGETS (USER_ID, MONTH_START, CATEGORY, AMOUNT) SELECT USER_ID, ?, CATEGORY, AMOUNT FROM MONEY_BUDGETS b "
                + "WHERE b.USER_ID = ? AND b.MONTH_START = ? AND NOT EXISTS (SELECT 1 FROM MONEY_BUDGETS x WHERE x.USER_ID = b.USER_ID AND x.MONTH_START = ? "
                + "AND ((x.CATEGORY IS NULL AND b.CATEGORY IS NULL) OR x.CATEGORY = b.CATEGORY))", ps -> {
            ps.setObject(1, to);
            ps.setBytes(2, Ids.toRaw(user.id()));
            ps.setObject(3, from);
            ps.setObject(4, to);
        });
        return summary(r.to());
    }

    // ---------------- pagos periódicos ----------------

    @GET
    @Path("/recurring")
    public List<Recurring> recurring() {
        return db.query("SELECT ID, TITLE, KIND, AMOUNT, CATEGORY, PERIOD, NEXT_DATE, ACTIVE, ACCOUNT_ID FROM MONEY_RECURRING WHERE USER_ID = ? ORDER BY ACTIVE DESC, NEXT_DATE",
                uid(), rs -> {
                    BigDecimal amt = money(rs.getBigDecimal(4));
                    String p = rs.getString(6);
                    BigDecimal monthly = switch (p) { case "WEEKLY" -> amt.multiply(new BigDecimal("52")).divide(new BigDecimal("12"), 2, RoundingMode.HALF_UP);
                        case "YEARLY" -> amt.divide(new BigDecimal("12"), 2, RoundingMode.HALF_UP); default -> amt; };
                    return new Recurring(Ids.fromRaw(rs.getBytes(1)), rs.getString(2), rs.getString(3), amt, rs.getString(5), p, rs.getObject(7, LocalDate.class),
                            rs.getInt(8) == 1, rs.getBytes(9) == null ? null : Ids.fromRaw(rs.getBytes(9)), monthly);
                });
    }

    @POST
    @Path("/recurring")
    public Response createRecurring(@Valid RecurringReq r) {
        UUID id = UUID.randomUUID();
        ownsAccount(r.accountId());
        db.update("INSERT INTO MONEY_RECURRING (ID, USER_ID, TITLE, KIND, AMOUNT, CATEGORY, PERIOD, NEXT_DATE, ACTIVE, ACCOUNT_ID) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                ps -> bindRec(ps, id, r));
        return Response.status(201).entity(recurring().stream().filter(x -> x.id().equals(id)).findFirst().orElseThrow()).build();
    }

    @PUT
    @Path("/recurring/{id}")
    public Recurring updateRecurring(@PathParam("id") UUID id, @Valid RecurringReq r) {
        ownsAccount(r.accountId());
        int n = db.update("UPDATE MONEY_RECURRING SET TITLE = ?, KIND = ?, AMOUNT = ?, CATEGORY = ?, PERIOD = ?, NEXT_DATE = ?, ACTIVE = ?, ACCOUNT_ID = ? WHERE ID = ? AND USER_ID = ?", ps -> {
            ps.setString(1, r.title().strip());
            ps.setString(2, r.kind());
            ps.setBigDecimal(3, money(r.amount()));
            ps.setString(4, r.category().strip());
            ps.setString(5, r.period());
            ps.setObject(6, r.nextDate());
            ps.setInt(7, Boolean.FALSE.equals(r.active()) ? 0 : 1);
            ps.setBytes(8, r.accountId() == null ? null : Ids.toRaw(r.accountId()));
            ps.setBytes(9, Ids.toRaw(id));
            ps.setBytes(10, Ids.toRaw(user.id()));
        });
        if (n == 0) throw new NotFoundException();
        return recurring().stream().filter(x -> x.id().equals(id)).findFirst().orElseThrow();
    }

    /** Confirma un pago previsto: crea el movimiento real (una sola vez por fecha) y adelanta la próxima fecha. */
    @POST
    @Path("/recurring/{id}/pay")
    @Transactional
    public Recurring pay(@PathParam("id") UUID id) {
        Recurring r = recurring().stream().filter(x -> x.id().equals(id)).findFirst().orElseThrow(NotFoundException::new);
        if (!r.active()) throw new IllegalArgumentException("Este pago está cancelado.");
        LocalDate next = switch (r.period()) { case "WEEKLY" -> r.nextDate().plusWeeks(1); case "YEARLY" -> r.nextDate().plusYears(1); default -> r.nextDate().plusMonths(1); };
        // Adelantar la fecha primero bloquea la fila: de dos pulsaciones simultáneas solo una encuentra la fecha antigua y crea el gasto.
        int moved = db.update("UPDATE MONEY_RECURRING SET NEXT_DATE = ? WHERE ID = ? AND USER_ID = ? AND NEXT_DATE = ?", ps -> bindAll(ps, List.of(next, id, user.id(), r.nextDate())));
        if (moved == 0) return recurring().stream().filter(x -> x.id().equals(id)).findFirst().orElseThrow();
        BigDecimal dup = one("SELECT COUNT(*) FROM MONEY_TX WHERE USER_ID = ? AND RECURRING_ID = ? AND TX_DATE = ?", ps -> bindAll(ps, List.of(user.id(), id, r.nextDate())));
        if (dup.signum() == 0) {
            insertTx(UUID.randomUUID(), new TxReq(r.nextDate(), r.kind(), r.amount(), r.category(), r.title(), null, r.accountId(), null, true), id);
        }
        return recurring().stream().filter(x -> x.id().equals(id)).findFirst().orElseThrow();
    }

    // ---------------- objetivos de ahorro ----------------

    @GET
    @Path("/goals")
    public List<Goal> goals() {
        return db.query("SELECT g.ID, g.NAME, g.TARGET, g.DUE_DATE, COALESCE((SELECT SUM(AMOUNT) FROM MONEY_GOAL_ENTRIES e WHERE e.GOAL_ID = g.ID), 0) "
                + "FROM MONEY_GOALS g WHERE g.USER_ID = ? ORDER BY g.CREATED_AT", uid(), rs -> {
                    BigDecimal target = money(rs.getBigDecimal(3));
                    BigDecimal saved = money(rs.getBigDecimal(5));
                    int pct = saved.multiply(new BigDecimal("100")).divide(target, 0, RoundingMode.DOWN).intValue();
                    return new Goal(Ids.fromRaw(rs.getBytes(1)), rs.getString(2), target, rs.getObject(4, LocalDate.class), saved,
                            target.subtract(saved).max(BigDecimal.ZERO), Math.max(0, Math.min(pct, 100)));
                });
    }

    @POST
    @Path("/goals")
    public Response createGoal(@Valid GoalReq r) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO MONEY_GOALS (ID, USER_ID, NAME, TARGET, DUE_DATE) VALUES (?, ?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(id));
            ps.setBytes(2, Ids.toRaw(user.id()));
            ps.setString(3, r.name().strip());
            ps.setBigDecimal(4, money(r.target()));
            ps.setObject(5, r.dueDate());
        });
        return Response.status(201).entity(goals().stream().filter(g -> g.id().equals(id)).findFirst().orElseThrow()).build();
    }

    @POST
    @Path("/goals/{id}/contribute")
    public Goal contribute(@PathParam("id") UUID id, @Valid Contribution c) {
        if (c.amount().signum() == 0) throw new IllegalArgumentException("El importe no puede ser 0.");
        Goal g = goals().stream().filter(x -> x.id().equals(id)).findFirst().orElseThrow(NotFoundException::new);
        if (c.amount().signum() < 0 && g.saved().add(c.amount()).signum() < 0) throw new IllegalArgumentException("No puedes retirar más de lo ahorrado.");
        db.update("INSERT INTO MONEY_GOAL_ENTRIES (USER_ID, GOAL_ID, ENTRY_DATE, AMOUNT) VALUES (?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(user.id()));
            ps.setBytes(2, Ids.toRaw(id));
            ps.setObject(3, c.date() == null ? LocalDate.now() : c.date());
            ps.setBigDecimal(4, money(c.amount()));
        });
        return goals().stream().filter(x -> x.id().equals(id)).findFirst().orElseThrow();
    }

    @DELETE
    @Path("/goals/{id}")
    public Response deleteGoal(@PathParam("id") UUID id) {
        int n = db.update("DELETE FROM MONEY_GOALS WHERE ID = ? AND USER_ID = ?", ps -> {
            ps.setBytes(1, Ids.toRaw(id));
            ps.setBytes(2, Ids.toRaw(user.id()));
        });
        if (n == 0) throw new NotFoundException();
        return Response.noContent().build();
    }

    // ---------------- exportación ----------------

    @GET
    @Path("/export")
    @Produces("text/csv")
    public Response export(@QueryParam("from") String from, @QueryParam("to") String to) {
        LocalDate[] r = range(null, from == null ? "1900-01-01" : from, to == null ? "2999-12-31" : to);
        List<Tx> all = find(null, r[0].toString(), r[1].minusDays(1).toString(), null, null, null, null, ""); // la copia va completa, sin el tope de la pantalla
        StringBuilder sb = new StringBuilder("﻿Fecha;Tipo;Importe;Categoría;Concepto;Fijo;Nota\n");
        for (Tx t : all) {
            sb.append(t.date()).append(';').append(t.kind()).append(';').append(t.amount().toPlainString().replace('.', ',')).append(';')
                    .append(csv(t.category())).append(';').append(csv(t.title())).append(';').append(t.fixed() ? "sí" : "no").append(';').append(csv(t.note())).append('\n');
        }
        return Response.ok(sb.toString()).header("Content-Disposition", "attachment; filename=\"fitona-economia.csv\"").build();
    }

    // ---------------- utilidades ----------------

    private static String csv(String s) {
        if (s == null) return "";
        String v = s.replace("\"", "\"\"").replace('\n', ' ');
        // Evita que Excel interprete el texto como fórmula.
        if (!v.isEmpty() && "=+-@".indexOf(v.charAt(0)) >= 0) v = "'" + v;
        return "\"" + v + "\"";
    }

    private Db.Binder uid() {
        return ps -> ps.setBytes(1, Ids.toRaw(user.id()));
    }

    private static void bindAll(java.sql.PreparedStatement ps, List<Object> args) throws SQLException {
        int i = 1;
        for (Object a : args) {
            if (a instanceof UUID u) ps.setBytes(i++, Ids.toRaw(u));
            else ps.setObject(i++, a);
        }
    }

    private void bindRec(java.sql.PreparedStatement ps, UUID id, RecurringReq r) throws SQLException {
        {
            ps.setBytes(1, Ids.toRaw(id));
            ps.setBytes(2, Ids.toRaw(user.id()));
            ps.setString(3, r.title().strip());
            ps.setString(4, r.kind());
            ps.setBigDecimal(5, money(r.amount()));
            ps.setString(6, r.category().strip());
            ps.setString(7, r.period());
            ps.setObject(8, r.nextDate());
            ps.setInt(9, Boolean.FALSE.equals(r.active()) ? 0 : 1);
            ps.setBytes(10, r.accountId() == null ? null : Ids.toRaw(r.accountId()));
        }
    }

    private static BigDecimal money(BigDecimal v) {
        return v == null ? BigDecimal.ZERO.setScale(2) : v.setScale(2, RoundingMode.HALF_UP);
    }

    private BigDecimal sum(String kind, LocalDate a, LocalDate b, Integer fixed) {
        return one("SELECT COALESCE(SUM(AMOUNT), 0) FROM MONEY_TX WHERE USER_ID = ? AND KIND = ? AND TX_DATE >= ? AND TX_DATE < ?" + (fixed == null ? "" : " AND FIXED = " + fixed),
                ps -> bindAll(ps, List.of(user.id(), kind, a, b)));
    }

    private BigDecimal one(String sql, Db.Binder b) {
        return money(db.queryOne(sql, b, rs -> rs.getBigDecimal(1)));
    }

    private static Tx tx(java.sql.ResultSet rs) throws SQLException {
        return new Tx(Ids.fromRaw(rs.getBytes(1)), rs.getObject(2, LocalDate.class), rs.getString(3), money(rs.getBigDecimal(4)), rs.getString(5), rs.getString(6),
                rs.getString(7), rs.getBytes(8) == null ? null : Ids.fromRaw(rs.getBytes(8)), rs.getBytes(9) == null ? null : Ids.fromRaw(rs.getBytes(9)),
                rs.getInt(10) == 1, rs.getBytes(11) == null ? null : Ids.fromRaw(rs.getBytes(11)));
    }

    private Tx one(UUID id) {
        Tx t = db.queryOne("SELECT ID, TX_DATE, KIND, AMOUNT, CATEGORY, TITLE, NOTE, ACCOUNT_ID, TO_ACCOUNT_ID, FIXED, RECURRING_ID FROM MONEY_TX WHERE ID = ? AND USER_ID = ?",
                ps -> bindAll(ps, List.of(id, user.id())), MoneyResource::tx);
        if (t == null) throw new NotFoundException();
        return t;
    }

    private void check(TxReq r) {
        ownsAccount(r.accountId());
        ownsAccount(r.toAccountId());
        if ("TRANSFER".equals(r.kind())) {
            if (r.accountId() == null || r.toAccountId() == null || r.accountId().equals(r.toAccountId())) {
                throw new IllegalArgumentException("Una transferencia necesita dos cuentas distintas.");
            }
        }
        LocalDate today = LocalDate.now();
        if (r.date().isBefore(today.minusYears(10)) || r.date().isAfter(today.plusYears(2))) throw new IllegalArgumentException("La fecha está fuera del rango admitido.");
    }

    private void ownsAccount(UUID account) {
        if (account == null) return;
        BigDecimal n = one("SELECT COUNT(*) FROM MONEY_ACCOUNTS WHERE ID = ? AND USER_ID = ?", ps -> bindAll(ps, List.of(account, user.id())));
        if (n.signum() == 0) throw new NotFoundException();
    }

    private void insertTx(UUID id, TxReq r, UUID recurring) {
        db.update("INSERT INTO MONEY_TX (ID, USER_ID, TX_DATE, KIND, AMOUNT, CATEGORY, TITLE, NOTE, ACCOUNT_ID, TO_ACCOUNT_ID, FIXED, RECURRING_ID) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", ps -> {
            ps.setBytes(1, Ids.toRaw(id));
            ps.setBytes(2, Ids.toRaw(user.id()));
            ps.setObject(3, r.date());
            ps.setString(4, r.kind());
            ps.setBigDecimal(5, money(r.amount()));
            ps.setString(6, r.category().strip());
            ps.setString(7, r.title().strip());
            ps.setString(8, r.note());
            ps.setBytes(9, r.accountId() == null ? null : Ids.toRaw(r.accountId()));
            ps.setBytes(10, r.toAccountId() == null || !"TRANSFER".equals(r.kind()) ? null : Ids.toRaw(r.toAccountId()));
            ps.setInt(11, Boolean.TRUE.equals(r.fixed()) ? 1 : 0);
            ps.setBytes(12, recurring == null ? null : Ids.toRaw(recurring));
        });
    }

    private static YearMonth ym(String s) {
        try {
            return s == null || s.isBlank() ? YearMonth.now() : YearMonth.parse(s);
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("Mes no válido (use AAAA-MM).");
        }
    }

    /** Intervalo [desde, hasta): un mes, o fechas explícitas (hasta incluida). */
    private static LocalDate[] range(String month, String from, String to) {
        try {
            if (from != null && !from.isBlank()) {
                LocalDate f = LocalDate.parse(from);
                LocalDate t = to == null || to.isBlank() ? f.plusMonths(1) : LocalDate.parse(to).plusDays(1);
                return new LocalDate[] {f, t};
            }
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("Fecha no válida (use AAAA-MM-DD).");
        }
        YearMonth m = ym(month);
        return new LocalDate[] {m.atDay(1), m.plusMonths(1).atDay(1)};
    }
}
