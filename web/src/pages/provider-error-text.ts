import { language, type Language } from '../language';
import { settingsErrorText } from './settings-error-text';

export interface ProviderFailure {
  text: string;
  detail?: string;
}

const known = new Map([
  ['no endpoint is configured', 'Configura la URL del proveedor.'],
  ['the endpoint is not a valid url', 'La URL del proveedor no es válida.'],
  ['the endpoint must start with http:// or https://', 'La URL del proveedor debe empezar por http:// o https://.'],
  ['the endpoint has no host', 'La URL del proveedor debe incluir el nombre o la dirección del servidor.'],
  ['no model is configured', 'Configura el nombre del modelo.'],
  ['the endpoint presented no certificate', 'El servidor no presentó un certificado.'],
  ["the endpoint's certificate is not the one you trusted", 'El certificado del proveedor cambió desde la última vez que le diste confianza.'],
  ["the endpoint's stream ended without a reply; check the model name", 'El proveedor cerró la conexión sin responder. Revisa el nombre del modelo.'],
  ['the endpoint returned no choices; check the model name', 'El proveedor no devolvió una respuesta. Revisa el nombre del modelo.'],
  ['malformed body', 'Los datos de la solicitud no tienen el formato esperado.'],
  ['malformed request', 'Los datos de la solicitud no tienen el formato esperado.'],
  ['not signed in', 'Inicia sesión para continuar.'],
  ['administrator access required', 'Esta acción requiere permisos de administración.'],
  ['settings store unavailable', 'El almacenamiento de configuración no está disponible.'],
  ['database unavailable', 'La base de datos no está disponible.'],
  ['could not read the settings', 'No se pudo leer la configuración.'],
  ['no such channel', 'No se encontró el canal de notificaciones.'],
  ['not permitted', 'No tienes permiso para realizar esta acción.'],
  ['this channel has no destination configured', 'Este canal aún no tiene un destino configurado.'],
  ['a channel needs a name', 'El canal necesita un nombre.'],
  ['unknown channel type', 'El tipo de canal no es válido.'],
  ['malformed webhook configuration', 'La configuración del webhook no tiene el formato esperado.'],
  ['a webhook channel needs at least one url', 'El canal de webhook necesita al menos una URL.'],
  ['no webhook urls configured', 'No se han configurado URL para el webhook.'],
  ['a threshold is a percentage and cannot be above 100', 'El umbral es un porcentaje y no puede superar el 100 %.'],
  ['the cooldown must be between 0 seconds and a day', 'El intervalo entre avisos debe estar entre 0 segundos y un día.'],
  ['malformed mail configuration', 'La configuración de correo no tiene el formato esperado.'],
  ['a mail channel needs at least one recipient in to, cc or bcc', 'El canal de correo necesita al menos un destinatario en Para, CC o CCO.'],
  ['no mailer configured', 'No hay un servicio de correo configurado.'],
  ['mailer: no smtp host configured', 'Configura la dirección del servidor SMTP.'],
  ['mailer: no recipients', 'Configura al menos un destinatario.'],
  ['smtp: unencrypted connection', 'El servidor SMTP no ofrece cifrado para enviar las credenciales.'],
  ['smtp: wrong host name', 'El nombre del servidor SMTP no coincide con el de la conexión.'],
]);

const httpFailures = new Map([
  [400, 'El proveedor rechazó el formato de la solicitud'],
  [401, 'El proveedor requiere autenticación o rechazó las credenciales'],
  [403, 'El proveedor denegó el acceso'],
  [404, 'No se encontró el recurso solicitado en el proveedor'],
  [405, 'El proveedor no admite el método de esta solicitud'],
  [422, 'El proveedor rechazó los datos de la solicitud'],
  [429, 'El proveedor limitó las solicitudes'],
]);

/**
 * Describe a provider response already sanitized by the server. Technical
 * text stays available for diagnosis, with no HTML interpretation.
 */
export function providerFailure(raw: unknown, fallback: string, selected: Language = language()): ProviderFailure {
  if (typeof raw !== 'string' || !raw.trim()) return { text: fallback };
  if (selected === 'en') return { text: raw };

  const oidc = /^The provider publishes its issuer as ("(?:[^"\\]|\\.)*")\. Enter it exactly like that, including any trailing slash\.$/.exec(raw);
  if (oidc) {
    return { text: `El proveedor publica ${oidc[1]} como emisor. Escríbelo tal como aparece, incluida la barra final si la hay.`, detail: raw };
  }
  const shared = settingsErrorText(raw, selected);
  const translated = known.get(raw.toLowerCase()) ?? (shared !== raw ? shared : undefined);
  if (translated) return { text: translated, detail: raw };

  if (/^the endpoint redirected;/i.test(raw)) {
    return { text: 'El proveedor redirigió la solicitud. Configura su URL final para proteger la clave de API.', detail: raw };
  }
  if (/^the endpoint must not carry a username or password;/i.test(raw)) {
    return { text: 'Retira el usuario y la contraseña de la URL del proveedor.', detail: raw };
  }
  if (/^unknown notification URL scheme\b/i.test(raw)) {
    return { text: 'El formato de la URL del webhook no es compatible.', detail: raw };
  }
  if (/^(?:to|cc|bcc): /i.test(raw)) {
    const field = /^(to|cc|bcc)/i.exec(raw)?.[0]?.toLowerCase();
    return { text: `Revisa los destinatarios del campo ${field === 'to' ? 'Para' : field === 'cc' ? 'CC' : 'CCO'}.`, detail: raw };
  }

  // A webhook channel may report several non-success replies at once.
  const http = [...raw.matchAll(/(?:^|;\s*)(?:[a-z][\w+.-]*:\s+)?HTTP\s+([345]\d{2})\b/gi)];
  if (http.length > 1) {
    return { text: `Se recibieron varias respuestas de error del proveedor (HTTP ${http.map((m) => m[1]).join(', ')}).`, detail: raw };
  }
  if (http.length === 1) {
    const code = Number(http[0]![1]);
    const message = httpFailures.get(code) ??
      (code >= 500 ? 'El servidor del proveedor informó de un fallo' : 'El proveedor respondió con un error');
    return { text: `${message} (HTTP ${code}).`, detail: raw };
  }
  const smtp = /^(?:SMTP:\s+)?([45]\d{2})(?:[ -]|$)/i.exec(raw);
  if (smtp) {
    const code = Number(smtp[1]);
    const message = code === 530 || code === 535
      ? 'El servidor SMTP requiere autenticación o rechazó las credenciales'
      : code < 500 ? 'El servidor SMTP informó de un fallo temporal' : 'El servidor SMTP rechazó la solicitud';
    return { text: `${message} (SMTP ${code}).`, detail: raw };
  }
  if (/\b(?:context deadline exceeded|i\/o timeout|timed?\s*out|timeout awaiting)\b/i.test(raw)) {
    return { text: 'Se agotó el tiempo de espera al conectar con el proveedor.', detail: raw };
  }
  if (/\bcertificate (?:has expired|is not yet valid)\b/i.test(raw)) {
    return { text: 'El certificado del proveedor está vencido o todavía no es válido. Revisa también la fecha del servidor.', detail: raw };
  }
  if (/\b(?:certificate|x509|tls handshake)\b/i.test(raw)) {
    return { text: 'Falló la conexión segura con el proveedor. Revisa el certificado y la configuración TLS.', detail: raw };
  }
  if (/\bno such host\b|\btemporary failure in name resolution\b/i.test(raw)) {
    return { text: 'No se pudo resolver el nombre del servidor del proveedor.', detail: raw };
  }
  if (/\b(?:connection refused|connection reset by peer|failed to fetch|load failed|network(?:error| request failed))\b/i.test(raw)) {
    return { text: 'No se pudo establecer o mantener la conexión.', detail: raw };
  }
  return { text: fallback, detail: raw };
}

export function appendProviderDetail(host: HTMLElement, diagnostic?: string): void {
  if (!diagnostic) return;
  const detail = document.createElement('span');
  detail.hidden = true;
  detail.style.overflowWrap = 'anywhere';
  detail.style.whiteSpace = 'pre-wrap';
  detail.textContent = diagnostic;
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'sbtn sbtn-ghost is-sm';
  toggle.style.marginInlineStart = '.25rem';
  toggle.textContent = 'Ver detalle técnico';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.addEventListener('click', () => {
    detail.hidden = !detail.hidden;
    toggle.textContent = detail.hidden ? 'Ver detalle técnico' : 'Ocultar detalle técnico';
    toggle.setAttribute('aria-expanded', String(!detail.hidden));
  });
  host.appendChild(toggle);
  host.appendChild(document.createElement('br'));
  host.appendChild(detail);
}
