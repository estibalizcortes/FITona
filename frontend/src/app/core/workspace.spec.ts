import { describe, expect, it } from 'vitest';
import { agreementLines, isOverdue } from './workspace';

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
});
