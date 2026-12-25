import { Injectable, inject, signal } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { Api } from './api';

/** Avisos en este dispositivo. En iPhone solo existen con FITona instalada en la pantalla de inicio (iOS 16.4 o posterior). */
@Injectable({ providedIn: 'root' })
export class Push {
  private readonly sw = inject(SwPush);
  private readonly api = inject(Api);
  readonly supported = this.sw.isEnabled && 'PushManager' in window && 'Notification' in window;
  readonly on = signal(false);
  readonly denied = signal(this.supported && Notification.permission === 'denied');

  /** Si este dispositivo ya estaba suscrito, lo vuelve a apuntar en el servidor por si se había olvidado. */
  async restore(serverPublicKey: string): Promise<void> {
    const s = await this.current();
    // Si el servidor ha cambiado de claves, la suscripción antigua ya no sirve: hay que volver a activarla.
    if (s && !sameKey(s.options.applicationServerKey, serverPublicKey)) return;
    if (s) await this.send(s);
    this.on.set(!!s);
  }
  /** Tiene que llamarse al tocar un botón: iOS no pregunta de otra forma. */
  async enable(serverPublicKey: string): Promise<void> {
    try { await (await this.current())?.unsubscribe(); await this.send(await this.sw.requestSubscription({ serverPublicKey })); this.on.set(true); }
    finally { this.denied.set(Notification.permission === 'denied'); }
  }
  async disable(): Promise<void> {
    const s = await this.current();
    if (s) { await this.api.raw('DELETE', '/wishes/push', { endpoint: s.endpoint }); await s.unsubscribe(); }
    this.on.set(false);
  }

  private async current(): Promise<PushSubscription | null> {
    return this.supported ? ((await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) ?? null) : null;
  }
  private send(s: PushSubscription): Promise<unknown> {
    const { p256dh, auth } = s.toJSON().keys ?? {};
    return this.api.raw('POST', '/wishes/push', { endpoint: s.endpoint, p256dh, auth });
  }
}

export function sameKey(key: ArrayBuffer | null, base64url: string): boolean {
  return !!key && btoa(String.fromCharCode(...new Uint8Array(key))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') === base64url;
}
