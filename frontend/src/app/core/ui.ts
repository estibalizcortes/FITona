import { Injectable, signal } from '@angular/core';

export interface Toast { text: string; kind: 'ok' | 'error'; undo?: () => void }
export interface Question { title: string; text?: string; yes: string; danger: boolean; answer: (v: boolean) => void }

/** Avisos breves y preguntas de confirmación de toda la aplicación (sustituyen a los cuadros nativos del navegador). */
@Injectable({ providedIn: 'root' })
export class Ui {
  readonly toasts = signal<Toast | null>(null);
  readonly question = signal<Question | null>(null);
  private timer: ReturnType<typeof setTimeout> | null = null;

  ok(text: string, undo?: () => void): void { this.show({ text, kind: 'ok', undo }); }
  error(text: string): void { this.show({ text, kind: 'error' }); }
  dismiss(): void { if (this.timer) clearTimeout(this.timer); this.timer = null; this.toasts.set(null); }

  /** Pregunta antes de algo que no se puede deshacer. La primera frase es el título; el resto, la explicación. */
  confirm(message: string, yes = 'Borrar', danger = true): Promise<boolean> {
    this.question()?.answer(false);
    const cut = message.indexOf('? ');
    const title = cut < 0 ? message : message.slice(0, cut + 1);
    const text = cut < 0 ? undefined : message.slice(cut + 2);
    return new Promise((resolve) => this.question.set({ title, text, yes, danger, answer: (v) => { this.question.set(null); resolve(v); } }));
  }

  private show(t: Toast): void {
    this.dismiss();
    this.toasts.set(t);
    this.timer = setTimeout(() => this.toasts.set(null), t.kind === 'error' || t.undo ? 7000 : 3500);
  }
}
