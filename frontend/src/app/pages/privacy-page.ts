import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-privacy-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <section>
      <h1>Política de privacidad</h1>
      <p class="warn" role="note"><strong>BORRADOR:</strong> este texto no ha sido revisado por una persona experta en protección de datos. Debe revisarse y completarse (responsable, contacto) antes de publicar la app.</p>
      <h2>Qué datos guardamos</h2>
      <p>Tu correo electrónico, una versión cifrada (no reversible) de tu contraseña, y lo que tú introduces: alimentos propios, recetas, registros de comidas, notas de trabajo y lo que anotes en Salud, Economía, Deporte y Cuidado personal. Los datos de alimentación, salud y actividad son <strong>datos de salud</strong>; solo los tratamos con tu consentimiento.</p>
      <h2>Para qué</h2>
      <p>Solo para que la app funcione para ti (guardar y calcular tus registros). No hay publicidad, no vendemos datos y no los compartimos con terceros, con una excepción que solo ocurre si tú lo permites (siguiente párrafo).</p>
      <h2>«¿Qué has comido?» con inteligencia artificial</h2>
      <p>Si el servidor tiene la IA activada y tú das tu permiso en «Registrar comida», el texto o la foto que envíes para interpretar se manda a <strong>Google (Gemini, nivel gratuito)</strong>. En ese nivel Google puede usarlos para mejorar sus productos. FITona no guarda la foto y la propuesta no se registra hasta que tú la confirmas. Puedes retirar el permiso cuando quieras desde la misma pantalla; sin permiso, el texto se interpreta en el servidor de FITona y las fotos no se envían.</p>
      <h2>Tus derechos</h2>
      <p>Puedes descargar todos tus datos y borrar tu cuenta y todo lo que contiene desde «Yo». El borrado es inmediato e irreversible.</p>
      <h2>Responsable y contacto</h2>
      <p>[Nombre del responsable y correo de contacto: pendiente de completar]</p>
      <p><a routerLink="/entrar">‹ Volver</a></p>
    </section>
  `,
})
export class PrivacyPage {}
