package es.fitona.app.infra;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/** Cuántas veces por hora puede una persona pedir algo que sale a Internet. */
// shortcut: contador en memoria de esta instancia (se pierde al reiniciar); pasar a tabla si hay varias instancias.
public final class HourlyLimit {

    private final int max;
    private final Map<UUID, Deque<Long>> calls = new ConcurrentHashMap<>();

    public HourlyLimit(int max) {
        this.max = max;
    }

    /** Apunta una petición; false si ya ha hecho las de esta hora. */
    public boolean allow(UUID user) {
        Deque<Long> mine = calls.computeIfAbsent(user, k -> new ArrayDeque<>());
        long now = System.currentTimeMillis();
        synchronized (mine) {
            while (!mine.isEmpty() && now - mine.peekFirst() > 3_600_000L) mine.pollFirst();
            if (mine.size() >= max) return false;
            mine.addLast(now);
            return true;
        }
    }
}
