import { Signal, WritableSignal, effect, inject, linkedSignal, untracked } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

/**
 * Pestaña enlazada con `?tab=` en los dos sentidos: un enlace la cambia aunque la pantalla ya esté abierta (registro rápido) y,
 * al tocarla, la dirección la recuerda (recargar o volver atrás no te devuelve a la primera).
 */
export function urlTab<T extends string>(param: Signal<string | undefined>, tabs: readonly (readonly [T, string])[]): WritableSignal<T> {
  const router = inject(Router);
  const route = inject(ActivatedRoute);
  const fromUrl = (): T => tabs.find((t) => t[0] === param())?.[0] ?? tabs[0][0];
  const tab = linkedSignal<T>(fromUrl);
  effect(() => {
    const t = tab();
    if (t !== fromUrl()) void router.navigate([], { relativeTo: route, queryParams: { tab: t === tabs[0][0] ? null : t }, queryParamsHandling: 'merge', replaceUrl: true });
  });
  return tab;
}

/**
 * Hoja que se puede abrir desde un enlace (`?nuevo=…`: botón ＋ del menú, registro rápido). Al cerrarla se limpia la dirección,
 * así que volver a pulsar el mismo enlace la abre otra vez.
 */
export function urlSheet<T extends string = string>(param: Signal<string | undefined>): WritableSignal<T | null> {
  const router = inject(Router);
  const route = inject(ActivatedRoute);
  const sheet = linkedSignal<T | null>(() => (param() as T | undefined) ?? null);
  effect(() => {
    if (sheet() === null && untracked(param)) void router.navigate([], { relativeTo: route, queryParams: { nuevo: null }, queryParamsHandling: 'merge', replaceUrl: true });
  });
  return sheet;
}
