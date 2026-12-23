export type TStatus = 'TODO' | 'DOING' | 'BLOCK' | 'DONE';
export interface WProject { id: string; name: string; description: string | null; archived: boolean; openTasks: number; doneTasks: number; summary: string | null }
export interface WTask { id: string; projectId: string | null; projectName: string | null; parentId: string | null; meetingId: string | null; title: string; description: string | null; status: TStatus; priority: 'LOW' | 'NORMAL' | 'HIGH'; dueDate: string | null; blockReason: string | null; recurrence: 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY'; completedOn: string | null }
export interface WMeeting { id: string; projectId: string | null; projectName: string | null; date: string; time: string | null; title: string; participants: string | null; notes: string | null; agreements: string | null; decisions: string | null; summary: string | null }

export const STATUS_TEXT: Record<TStatus, string> = { TODO: 'Pendiente', DOING: 'En progreso', BLOCK: 'Bloqueada', DONE: 'Completada' };
export const PRIORITY_TEXT = { LOW: 'Baja', NORMAL: 'Normal', HIGH: 'Alta' } as const;
export const RECURRENCE_TEXT = { NONE: 'No se repite', DAILY: 'Cada día', WEEKLY: 'Cada semana', MONTHLY: 'Cada mes' } as const;

/** Una tarea abierta con fecha anterior a hoy está vencida (sin dramatismo: solo se etiqueta). */
export function isOverdue(t: Pick<WTask, 'status' | 'dueDate'>, today: string): boolean {
  return t.status !== 'DONE' && !!t.dueDate && t.dueDate < today;
}
/** Acuerdos de una reunión: una línea = un acuerdo; se ignoran las vacías. */
export function agreementLines(text: string | null | undefined): string[] {
  return (text ?? '').split('\n').map((l) => l.trim()).filter((l) => l.length > 0);
}

const TABS = ['#4dbdf2', '#ffb347', '#ff8fb4', '#8dd64c', '#bd97f4', '#4fd3b3', '#ffcf3d', '#ff9c57'];
/** Color fijo de cada proyecto (sale de su identificador: no hay que elegirlo ni guardarlo). */
export function projectColor(id: string | null): string { return TABS[[...(id ?? '')].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % TABS.length]; }
/** Cuerpo para guardar una tarea ya existente con algún cambio (el servidor pide todos los campos). */
export function taskBody(t: WTask, over: Partial<WTask> = {}): Record<string, unknown> {
  const x = { ...t, ...over };
  return { title: x.title, projectId: x.projectId, parentId: x.parentId, description: x.description, status: x.status, priority: x.priority, dueDate: x.dueDate, blockReason: x.status === 'BLOCK' ? x.blockReason : null, recurrence: x.recurrence };
}
export interface TaskGroup { title: string; tasks: WTask[]; late?: boolean }
/** Tareas abiertas por cuándo tocan; dentro, primero lo prioritario. Las subtareas van con su tarea si está en la lista. */
export function groupTasks(tasks: WTask[], today: string, weekEnd: string): TaskGroup[] {
  const ids = new Set(tasks.map((t) => t.id));
  const tops = tasks.filter((t) => !t.parentId || !ids.has(t.parentId));
  const rank = { HIGH: 0, NORMAL: 1, LOW: 2 };
  const pick = (f: (t: WTask) => boolean): WTask[] => tops.filter(f).sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? '') || rank[a.priority] - rank[b.priority]).flatMap((t) => [t, ...tasks.filter((s) => s.parentId === t.id)]);
  const open = (t: WTask): boolean => t.status !== 'DONE';
  return [
    { title: 'De días anteriores', late: true, tasks: pick((t) => open(t) && !!t.dueDate && t.dueDate < today) }, { title: 'Hoy', tasks: pick((t) => open(t) && t.dueDate === today) },
    { title: 'Esta semana', tasks: pick((t) => open(t) && !!t.dueDate && t.dueDate > today && t.dueDate <= weekEnd) }, { title: 'Más adelante', tasks: pick((t) => open(t) && !!t.dueDate && t.dueDate > weekEnd) },
    { title: 'Sin fecha', tasks: pick((t) => open(t) && !t.dueDate) }, { title: 'Hechas', tasks: pick((t) => !open(t)) },
  ].filter((g) => g.tasks.length);
}
/** Las mismas tareas por proyecto (en el orden de la lista de proyectos; las sueltas, al final) y, dentro, por cuándo tocan. */
export function groupByProject(tasks: WTask[], projects: { id: string; name: string }[], today: string): { id: string; title: string; tasks: WTask[] }[] {
  const names = new Map(projects.map((p) => [p.id, p.name]));
  for (const t of tasks) if (t.projectId && !names.has(t.projectId)) names.set(t.projectId, t.projectName ?? 'Proyecto');
  return [...names, ['', 'Sin proyecto'] as const].map(([id, title]) => ({ id, title, tasks: groupTasks(tasks.filter((t) => (t.projectId ?? '') === id), today, today).flatMap((g) => g.tasks) })).filter((g) => g.tasks.length);
}
