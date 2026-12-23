import { describe, expect, it } from 'vitest';
import { agreementLines, groupTasks, isOverdue, WTask } from './workspace';

describe('workspace', () => {
  it('solo las tareas abiertas con fecha pasada están vencidas', () => {
    expect(isOverdue({ status: 'TODO', dueDate: '2026-01-01' }, '2026-02-01')).toBe(true);
    expect(isOverdue({ status: 'DONE', dueDate: '2026-01-01' }, '2026-02-01')).toBe(false);
    expect(isOverdue({ status: 'TODO', dueDate: null }, '2026-02-01')).toBe(false);
    expect(isOverdue({ status: 'TODO', dueDate: '2026-02-01' }, '2026-02-01')).toBe(false);
  });
  it('trocea los acuerdos por líneas', () => {
    expect(agreementLines('Enviar informe\n\n  Revisar visor  \n')).toEqual(['Enviar informe', 'Revisar visor']);
    expect(agreementLines(null)).toEqual([]);
  });
  it('agrupa por cuándo toca, con lo prioritario primero y las subtareas junto a su tarea', () => {
    const t = (id: string, dueDate: string | null, over = {}) => ({ id, title: id, dueDate, parentId: null, status: 'TODO', priority: 'NORMAL', ...over }) as unknown as WTask;
    const g = groupTasks([t('a', '2026-12-23'), t('sub', null, { parentId: 'b' }), t('b', '2026-12-23', { priority: 'HIGH' }), t('vieja', '2026-12-01'), t('nada', null), t('fin', '2026-12-01', { status: 'DONE' })], '2026-12-23', '2026-12-27');
    expect(g.map((x) => [x.title, x.tasks.map((y) => y.id).join()])).toEqual([['De días anteriores', 'vieja'], ['Hoy', 'b,sub,a'], ['Sin fecha', 'nada'], ['Hechas', 'fin']]);
  });
});
