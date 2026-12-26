import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-privacy-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <section>
      <div class="between head"><h1>Política de privacidad</h1></div>
      <p class="warn" role="note"><strong>BORRADOR:</strong> este texto no ha sido revisado por una persona experta en protección de datos. Debe revisarse y completarse (responsable, contacto) antes de publicar la app.</p>
      <h2>Qué datos guardamos</h2>
      <p>Tu correo electrónico, una versión cifrada (no reversible) de tu contraseña, y lo que tú introduces: alimentos propios, recetas, registros de comidas, notas de trabajo, viajes, deseos, inspiraciones, tu biblioteca de libros (con tus estrellas y reseñas) y lo que anotes en Salud, Economía, Deporte y Cuidado personal. Los datos de alimentación, salud y actividad son <strong>datos de salud</strong>; solo los tratamos con tu consentimiento.</p>
      <h2>Para qué</h2>
      <p>Solo para que la app funcione para ti (guardar y calcular tus registros). No hay publicidad, no vendemos datos y no los compartimos con terceros, con una excepción que solo ocurre si tú lo permites (la lectura con inteligencia artificial).</p>
      <p>La lista de la compra es solo tuya mientras no la compartas. Si das tu código a alguien, esa persona verá la lista, tu nombre y quién apunta o compra cada cosa. Nada más de tu cuenta. Puedes dejar de compartirla cuando quieras.</p>
      <h2>Lectura de fotos y textos con inteligencia artificial</h2>
      <p>Si el servidor tiene la IA activada, puedes rellenar cosas con una foto o una captura en vez de escribirlas. Para leerla, la imagen (o el texto de tu comida) se envía a <strong>Google (Gemini)</strong>; si se usa su nivel gratuito, Google puede utilizar lo enviado para mejorar sus productos y personas de su equipo pueden revisarlo.</p>
      <p>Solo se envía lo que tú eliges, después de decirte qué contiene, y con un permiso distinto para cada tipo de dato:</p>
      <ul>
        <li>Comida: fotos de platos y etiquetas nutricionales.</li>
        <li>Deporte: capturas de tus actividades.</li>
        <li>Economía: tiques, facturas y capturas de movimientos del banco.</li>
        <li>Salud: capturas de sueño, mediciones, medicamentos, prospectos y recetas.</li>
        <li>Trabajo: notas, capturas y documentos. Comprueba antes que puedes compartirlos.</li>
        <li>Cuidado personal: fotos de productos.</li>
        <li>Deseos: capturas de productos en tiendas.</li>
        <li>Inspiración: el enlace de YouTube, el vídeo, las capturas y los textos de cada ficha.</li>
      </ul>
      <p>FITona no guarda las imágenes (en Inspiración, solo una miniatura de la primera captura). Los vídeos que subes se borran de nuestro servidor y del de Google al terminar de leerlos. Lo leído es una propuesta: no se registra nada hasta que lo revisas y lo confirmas. Puedes retirar cada permiso cuando quieras desde «Yo»; sin él, no se envía nada y todo se puede escribir a mano.</p>
      <h2>Precios y avisos de Deseos</h2>
      <p>Para mirar un precio, nuestro servidor abre el enlace que has guardado. La tienda recibe esa visita, pero no quién eres. Si activas los avisos, el mensaje llega cifrado a través del servicio de notificaciones de tu dispositivo (Apple, Google, Mozilla o Microsoft). Puedes quitarlos en Deseos, y también se quitan al cerrar sesión.</p>
      <h2>Enlaces de Inspiración</h2>
      <p>Al guardar un enlace, nuestro servidor pregunta por él a su plataforma o abre la página, sin decir quién eres. La descripción y los comentarios de YouTube se borran a los 28 días como mucho. Si buscas datos de un libro, una película o un anime, solo se envía el título a Open Library, Google Books, Wikipedia o AniList.</p>
      <h2>Lectura</h2>
      <p>El archivo que exportas de Mistbook se guarda solo en tu cuenta. Si pides buscar las portadas, nuestro servidor envía a Open Library el ISBN, el título y el autor de tus libros, sin decir quién eres. Tus reseñas y tus estrellas no se envían a nadie.</p>
      <h2>Tus derechos</h2>
      <p>Puedes descargar todos tus datos y borrar tu cuenta y todo lo que contiene desde «Yo». El borrado es inmediato e irreversible.</p>
      <h2>Responsable y contacto</h2>
      <p>[Nombre del responsable y correo de contacto: pendiente de completar]</p>
      <p><a class="btn" routerLink="/inicio">Volver</a></p>
    </section>
  `,
})
export class PrivacyPage {}
