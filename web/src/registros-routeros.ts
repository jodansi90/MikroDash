import type { Language } from './language';

type Rule = readonly [pattern: RegExp, translation: string | ((...values: string[]) => string)];

const topicLabels = new Map([
  ['account', 'cuentas'], ['critical', 'crítico'], ['debug', 'depuración'], ['info', 'información'],
  ['warning', 'advertencia'], ['error', 'error'], ['system', 'sistema'], ['firewall', 'cortafuegos'],
  ['forward', 'reenvío'], ['wireless', 'inalámbrico'], ['fetch', 'descargas'], ['script', 'scripts'],
  ['interface', 'interfaz'], ['route', 'rutas'], ['packet', 'paquetes'], ['event', 'evento'],
  ['ppp', 'PPP'], ['pppoe', 'PPPoE'], ['dhcp', 'DHCP'], ['wifi', 'Wi-Fi'], ['wireguard', 'WireGuard'],
  ['ssld', 'servicio TLS'],
]);

const severityLabels: Readonly<Record<string, string>> = {
  info: 'Información', warning: 'Advertencia', error: 'Error',
  critical: 'Crítico', debug: 'Depuración',
};

const wirelessReasons = new Map([
  ['connection lost', 'se perdió la conexión'],
  ['not responding', 'sin respuesta'],
  ['received deauth', 'se recibió una desautenticación'],
  ['received disassoc', 'se recibió una desasociación'],
]);

function wirelessDetails(signal?: string, channel?: string): string {
  return (signal ? ', intensidad de señal ' + signal : '') +
    (channel ? ', canal ' + channel : '');
}

// Only known RouterOS templates are translated. The original remains available
// even when the translated summary omits the command or another technical detail.
const account: readonly Rule[] = [
  [/^user (.+?) logged in from (\S+) via (\S+)$/, 'El usuario $1 inició sesión desde $2 mediante $3'],
  [/^user (.+?) logged out from (\S+) via (\S+)$/, 'El usuario $1 cerró sesión desde $2 mediante $3'],
  [/^login failure for user (.+?) from (\S+) via (\S+)$/, 'Falló el inicio de sesión del usuario $1 desde $2 mediante $3'],
];
const wireless: readonly Rule[] = [
  [/^([\da-f]{2}(?::[\da-f]{2}){5}@.+?) roamed to ([\da-f]{2}(?::[\da-f]{2}){5}@.+?), signal strength (-?\d+)(?:, channel (\S+))?$/i,
    (_line, device, destination, signal, channel) => device + ' cambió a ' + destination + wirelessDetails(signal, channel)],
  [/^([\da-f]{2}(?::[\da-f]{2}){5}@.+?) connected(?:, signal strength (-?\d+))?(?:, channel (\S+))?$/i,
    (_line, device, signal, channel) => device + ' se conectó' + wirelessDetails(signal, channel)],
  [/^([\da-f]{2}(?::[\da-f]{2}){5}@.+?) disconnected(?:, (?!signal strength |channel )(.+?))?(?:, signal strength (-?\d+))?(?:, channel (\S+))?$/i,
    (_line, device, reason, signal, channel) => device + ' se desconectó' +
      (reason ? ', ' + (wirelessReasons.get(reason.toLowerCase()) ?? 'motivo disponible en el original') : '') +
      wirelessDetails(signal, channel)],
];
const ppp: readonly Rule[] = [
  [/^(.+?):? logged in, (.+) from (\S+)$/, '$1: inicio de sesión, $2 desde $3'],
  [/^(.+?):? logged out, (.+) from (\S+)$/, '$1: cierre de sesión, $2 desde $3'],
  [/^(.+?): authenticat(?:ed|ion successful)$/, '$1: autenticación correcta'],
  [/^(.+?): connected$/, '$1: conexión establecida'],
  [/^(.+?): disconnected$/, '$1: desconectado'],
  [/^(.+?): terminating\.\.\. - peer is not responding$/, '$1: cerrando la conexión porque el par no responde'],
  [/^PPPoE connection established from ([\da-f]{2}(?::[\da-f]{2}){5})$/i, 'Conexión PPPoE establecida desde $1'],
];

const rulesByTopic = new Map<string, readonly Rule[]>([
  ['account', account],
  ['system', [
    ...account,
    [/^log rule changed by (.+)$/, 'Regla de registro modificada por $1'],
    [/^static dns entry added by (\S+)(?: \(.*\))?$/, '$1 agregó una entrada DNS estática'],
    [/^static dns entry changed by (\S+)(?: \(.*\))?$/, '$1 modificó una entrada DNS estática'],
    [/^static dns entry removed by (\S+)(?: \(.*\))?$/, '$1 eliminó una entrada DNS estática'],
    [/^interface list member added by (\S+)(?: \(.*\))?$/, '$1 agregó una interfaz a una lista'],
    [/^detect-internet settings changed by (\S+)(?: \(.*\))?$/, '$1 modificó la configuración de detección de Internet'],
    [/^router rebooted$/, 'El router se reinició'],
    [/^router rebooted without proper shutdown$/, 'El router se reinició sin apagarse correctamente'],
  ]],
  ['dhcp', [
    [/^(.+?) assigned (\S+) for ([\da-f]{2}(?::[\da-f]{2}){5}(?: .+)?)$/i, '$1 asignó $2 a $3'],
    [/^(.+?) deassigned (\S+) for ([\da-f]{2}(?::[\da-f]{2}){5}(?: .+)?)$/i, '$1 retiró la concesión $2 de $3'],
    [/^(.+?) offering lease (\S+) for ([\da-f]{2}(?::[\da-f]{2}){5}) without success$/i, '$1 intentó ofrecer la concesión $2 a $3 sin éxito'],
  ]],
  ['wireless', wireless],
  ['wifi', wireless],
  ['ppp', ppp],
  ['pppoe', ppp],
  ['wireguard', [
    [/^(.+?): Handshake for peer did not complete after (\d+) seconds, retrying \(try (\d+)\)$/, '$1: no se completó la negociación con el par después de $2 segundos. Reintentando (intento $3)'],
  ]],
  ['interface', [
    [/^(\S+) detect LAN$/, '$1: red local detectada'],
    [/^(\S+) detect WAN$/, '$1: red WAN detectada'],
    [/^(\S+) detect INTERNET$/, '$1: acceso a Internet detectado'],
    [/^(\S+) detect UNKNOWN$/, '$1: estado de conectividad desconocido'],
    [/^(.+?) link up \(speed (\S+), (full|half) duplex\)$/,
      (_line, iface, speed, duplex) => iface + ': enlace activo (velocidad ' + speed +
        ', dúplex ' + (duplex === 'full' ? 'completo' : 'medio') + ')'],
    [/^(.+?) link up(?: \((.+)\))?$/,
      (_line, iface, detail) => iface + ': enlace activo' + (detail ? ' (' + detail + ')' : '')],
    [/^(.+?) link down$/, '$1: enlace caído'],
  ]],
  ['ssld', [
    [/^server session, sermgr, ssl: peer suggested unsupported TLS version$/,
      'Sesión del servidor (sermgr): el par propuso una versión de TLS no compatible'],
  ]],
  ['fetch', [
    [/^Download from (\S+) FINISHED$/, 'Descarga desde $1 completada'],
  ]],
]);

export function routerLogDisplay(topics: string, message: string, selected: Language): { topics: string; message: string } {
  if (selected === 'en') return { topics, message };

  const originalTopics = topics.split(',').map((topic) => topic.trim());
  const topicList = originalTopics.map((topic) => topic.toLowerCase());
  const label = topics ? topicList.map((topic, i) => topicLabels.get(topic) ?? originalTopics[i]).join(', ') : '';
  // Messages from scripts and user-defined prefixes can resemble built-in ones.
  if (topicList.includes('script')) return { topics: label, message };

  const severity = /^:(Info|Warning|Error|Critical|Debug): (.*)$/.exec(message);
  const body = (severity?.[2] ?? message).trimEnd();
  for (const topic of topicList) {
    for (const [pattern, translation] of rulesByTopic.get(topic) ?? []) {
      const matched = pattern.exec(body);
      if (!matched) continue;
      const translated = typeof translation === 'string' ? body.replace(pattern, translation) : translation(...matched);
      const prefix = severity ? severityLabels[severity[1]!.toLowerCase()] + ': ' : '';
      return { topics: label, message: prefix + translated };
    }
  }
  return { topics: label, message: message ? 'Mensaje de RouterOS sin traducción disponible' : '' };
}
