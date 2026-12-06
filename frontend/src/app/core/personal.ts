/** Configuración de los módulos Salud, Economía, Deporte y Cuidado personal (misma pantalla, distintos campos). */
export type PersonalModule = 'health' | 'money' | 'sport' | 'care';

export interface PersonalEntry {
  id: string; module: PersonalModule; kind: string; date: string; title: string;
  amount: number | null; minutes: number | null; detail: string | null; doneOn: string | null;
}
export type PersonalRequest = Omit<PersonalEntry, 'id' | 'module'>;

export interface KindConfig {
  kind: string; label: string; title: string;
  /** Etiqueta del número (sin ella no se pide). */
  amount?: string;
  unit?: string;
  required?: boolean;
  minutes?: boolean;
  detail: string;
  /** Con fecha propia; sin ella es una ficha permanente (medicación, rutina, producto). */
  dated?: boolean;
  /** Admite marcar «hecho hoy». */
  daily?: boolean;
}

export const PERSONAL: Record<PersonalModule, { name: string; consent: boolean; monthly: boolean; kinds: KindConfig[] }> = {
  health: { name: 'Salud', consent: true, monthly: false, kinds: [
    { kind: 'MEDICATION', label: 'Medicación', title: 'Medicamento', detail: 'Dosis y horario', daily: true },
    { kind: 'APPOINTMENT', label: 'Citas', title: 'Cita', detail: 'Hora, lugar, notas', dated: true },
    { kind: 'RECORD', label: 'Registros', title: 'Qué registras', amount: 'Valor (opcional)', detail: 'Notas', dated: true },
  ] },
  money: { name: 'Economía', consent: false, monthly: true, kinds: [
    { kind: 'EXPENSE', label: 'Gastos', title: 'Categoría', amount: 'Importe (€)', unit: '€', required: true, detail: 'Notas', dated: true },
    { kind: 'INCOME', label: 'Ingresos', title: 'Concepto', amount: 'Importe (€)', unit: '€', required: true, detail: 'Notas', dated: true },
    { kind: 'BUDGET', label: 'Presupuestos', title: 'Categoría (igual que en el gasto)', amount: 'Límite del mes (€)', unit: '€', required: true, detail: 'Notas', dated: true },
  ] },
  sport: { name: 'Deporte', consent: true, monthly: true, kinds: [
    { kind: 'RUN', label: 'Carreras', title: 'Nombre', amount: 'Distancia (km)', unit: 'km', required: true, minutes: true, detail: 'Notas', dated: true },
    { kind: 'STRENGTH', label: 'Fuerza', title: 'Ejercicio', amount: 'Peso (kg, opcional)', unit: 'kg', minutes: true, detail: 'Series y repeticiones', dated: true },
  ] },
  care: { name: 'Cuidado personal', consent: false, monthly: false, kinds: [
    { kind: 'ROUTINE', label: 'Rutinas', title: 'Rutina', detail: 'Pasos', daily: true },
    { kind: 'PRODUCT', label: 'Productos', title: 'Producto', detail: 'Para qué, cuándo, notas' },
  ] },
};

/** Suma exacta a 2 decimales (en céntimos, sin errores de coma flotante). */
export function sum(entries: { amount: number | null }[]): number {
  return entries.reduce((t, e) => t + Math.round((e.amount ?? 0) * 100), 0) / 100;
}

const key = (s: string) => s.trim().toLocaleLowerCase('es-ES');

/** Gastado en la categoría de un presupuesto (sin distinguir mayúsculas). */
export function spentOn(entries: PersonalEntry[], category: string): number {
  return sum(entries.filter((e) => e.kind === 'EXPENSE' && key(e.title) === key(category)));
}

/** «5,2» o «5.2» -> 5.2; vacío -> null; no válido o negativo -> NaN. */
export function parseAmount(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (!t) return null;
  return /^\d{1,10}(\.\d{1,2})?$/.test(t) ? Number(t) : NaN;
}
