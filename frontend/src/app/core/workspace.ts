export type TStatus = 'TODO' | 'DOING' | 'BLOCK' | 'DONE';
export interface WProject { id: string; name: string; description: string | null; archived: boolean; openTasks: number; doneTasks: number }
export interface WTask { id: string; projectId: string | null; projectName: string | null; parentId: string | null; meetingId: string | null; title: string; description: string | null; status: TStatus; priority: 'LOW' | 'NORMAL' | 'HIGH'; dueDate: string | null; blockReason: string | null; recurrence: 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY'; completedOn: string | null }
export interface WMeeting { id: string; projectId: string | null; projectName: string | null; date: string; time: string | null; title: string; participants: string | null; notes: string | null; agreements: string | null; decisions: string | null }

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
