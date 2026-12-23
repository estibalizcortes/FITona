import { describe, expect, it } from 'vitest';
import { agreementLines, groupByProject, groupTasks, isOverdue, WTask } from './workspace';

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

describe('tareas por proyecto', () => {
  const t = (title: string, projectId: string | null, dueDate: string | null = null) => ({ id: title, parentId: null, title, projectId, projectName: projectId && 'P', dueDate, status: 'TODO', priority: 'NORMAL' }) as unknown as WTask;
  it('sigue el orden de los proyectos y deja las sueltas al final', () => {
    const g = groupByProject([t('a', null), t('b', 'p2'), t('c', 'p1')], [{ id: 'p1', name: 'Uno' }, { id: 'p2', name: 'Dos' }, { id: 'p3', name: 'Vacío' }], '2026-01-01');
    expect(g.map((x) => x.title)).toEqual(['Uno', 'Dos', 'Sin proyecto']);
  });
  it('no pierde tareas de un proyecto que ya no está en la lista ni desordena las fechas', () => {
    const g = groupByProject([t('tarde', 'x', '2026-02-01'), t('antes', 'x', '2026-01-02')], [], '2026-01-01');
    expect(g).toHaveLength(1);
    expect(g[0].tasks.map((x) => x.title)).toEqual(['antes', 'tarde']);
  });
});
