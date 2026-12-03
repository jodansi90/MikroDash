import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { makeDoc, withDocument } from './dom-shim.js';
import { onLogsHistory, onLogsNew } from '../src/pages/dashboard-card-logs';
import { initLogsPage } from '../src/pages/logs';
import { testResultMessage } from '../src/pages/router-form';
import { setupTestResultText } from '../src/pages/setup-overlay';
import { providerFailure } from '../src/pages/provider-error-text';
import { routerLogDisplay } from '../src/registros-routeros';
import type { LogEntry } from '../src/gen/payloads';
import type { Socket } from '../src/socket';

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (key: string) => key === 'mkd_ui_language' ? 'es' : null },
});

test('registros del CCR2116 conservan cuenta, medio, interfaz, IP y MAC', () => {
  const account = 'system,info,account';
  const ppp = 'pppoe,ppp,info';
  const session = '<pppoe-cliente>';
  const cases = [
    [account, 'user Admin logged in from 192.0.2.50 via winbox', 'El usuario Admin inició sesión desde 192.0.2.50 mediante winbox'],
    [account, 'user Admin logged out from 192.0.2.50 via winbox', 'El usuario Admin cerró sesión desde 192.0.2.50 mediante winbox'],
    [ppp, session + ': terminating... - peer is not responding', session + ': cerrando la conexión porque el par no responde'],
    [ppp, session + ': disconnected', session + ': desconectado'],
    [ppp, session + ': authenticated', session + ': autenticación correcta'],
    [ppp, session + ': connected', session + ': conexión establecida'],
    [ppp, 'PPPoE connection established from 02:01:02:03:04:05', 'Conexión PPPoE establecida desde 02:01:02:03:04:05'],
    [ppp, session + ': logged in, 192.0.2.3 from 02:01:02:03:04:05', session + ': inicio de sesión, 192.0.2.3 desde 02:01:02:03:04:05'],
    [ppp, session + ': logged out, 17 0 0 from 192.0.2.3', session + ': cierre de sesión, 17 0 0 desde 192.0.2.3'],
    [ppp, '192.0.2.18 logged in, 192.0.2.3 from 02:01:02:03:04:05', '192.0.2.18: inicio de sesión, 192.0.2.3 desde 02:01:02:03:04:05'],
    [ppp, '192.0.2.18 logged out, 17 0 0 1 2 from 02:01:02:03:04:05', '192.0.2.18: cierre de sesión, 17 0 0 1 2 desde 02:01:02:03:04:05'],
  ];
  for (const [topics, original, spanish] of cases) {
    assert.equal(routerLogDisplay(topics, original, 'es').message, spanish);
    assert.deepEqual(routerLogDisplay(topics, original, 'en'), { topics, message: original });
  }
  assert.equal(routerLogDisplay(account, cases[0][1], 'es').topics, 'sistema, información, cuentas');
});

test('registros conocidos de Wi-Fi, DHCP y WireGuard conservan detalles técnicos', () => {
  const wifi = '02:01:02:03:04:05@wifi(pruebas)';
  assert.equal(routerLogDisplay('wireless,info',
    `:Info: ${wifi} disconnected, connection lost, signal strength -77`, 'es').message,
    `Información: ${wifi} se desconectó, se perdió la conexión, intensidad de señal -77`);
  assert.equal(routerLogDisplay('wireless,info',
    `${wifi} disconnected, signal strength -83`, 'es').message,
    `${wifi} se desconectó, intensidad de señal -83`);
  assert.equal(routerLogDisplay('dhcp,warning',
    ':Warning: DHCP-test offering lease 192.0.2.19 for 02:01:02:03:04:05 without success', 'es').message,
    'Advertencia: DHCP-test intentó ofrecer la concesión 192.0.2.19 a 02:01:02:03:04:05 sin éxito');
  assert.equal(routerLogDisplay('wireguard,info',
    'wg-test: [peer-1] public-key-test: Handshake for peer did not complete after 5 seconds, retrying (try 2)', 'es').message,
    'wg-test: [peer-1] public-key-test: no se completó la negociación con el par después de 5 segundos. Reintentando (intento 2)');
  const script = 'user Admin logged in from 192.0.2.50 via api';
  assert.equal(routerLogDisplay('script,system,info', script, 'es').message, script);
  assert.deepEqual(routerLogDisplay('custom-topic', 'Vendor diagnostic <x>', 'es'),
    { topics: 'custom-topic', message: 'Mensaje de RouterOS sin traducción disponible' });
  assert.equal(routerLogDisplay('wireless,info',
    `${wifi} disconnected, firmware note, signal strength -83`, 'es').message,
    `${wifi} se desconectó, motivo disponible en el original, intensidad de señal -83`);
});

test('los registros de MikroTik Casa traducen canales Wi-Fi, TLS, detección y dúplex', () => {
  const wifi = '02:01:02:03:04:05@wifi1(Red de prueba)';
  const actor = 'tcp-msg(winbox):operador@192.0.2.10';
  const cases = [
    ['wireless,info', wifi + ' connected, signal strength -55, channel 5700/ax/eeCe',
      wifi + ' se conectó, intensidad de señal -55, canal 5700/ax/eeCe'],
    ['wireless,info', wifi + ' disconnected, connection lost, signal strength -77, channel 5700/ax/eeCe',
      wifi + ' se desconectó, se perdió la conexión, intensidad de señal -77, canal 5700/ax/eeCe'],
    ['wireless,info', wifi + ' disconnected, not responding, signal strength -83, channel 2432/ax/Ce',
      wifi + ' se desconectó, sin respuesta, intensidad de señal -83, canal 2432/ax/Ce'],
    ['wireless,info', wifi + ' disconnected, channel 2432/ax/Ce',
      wifi + ' se desconectó, canal 2432/ax/Ce'],
    ['ssld,error', 'server session, sermgr, ssl: peer suggested unsupported TLS version',
      'Sesión del servidor (sermgr): el par propuso una versión de TLS no compatible'],
    ['system,info', 'interface list member added by ' + actor +
      ' (*3 = /interface list member add interface=ether1 list=WAN)',
      actor + ' agregó una interfaz a una lista'],
    ['system,info', 'detect-internet settings changed by ' + actor +
      ' (/interface detect-internet set detect-interface-list=WAN)',
      actor + ' modificó la configuración de detección de Internet'],
    ['interface,info', 'ether1 detect LAN', 'ether1: red local detectada'],
    ['interface,info', 'ether1 detect UNKNOWN', 'ether1: estado de conectividad desconocido'],
    ['interface,info', 'ether1 detect INTERNET', 'ether1: acceso a Internet detectado'],
    ['interface,info', 'ether3 link up (speed 100M, full duplex)',
      'ether3: enlace activo (velocidad 100M, dúplex completo)'],
    ['interface,info', 'ether3 link up (speed 10M, half duplex)',
      'ether3: enlace activo (velocidad 10M, dúplex medio)'],
  ];
  for (const [topics, original, spanish] of cases) {
    assert.equal(routerLogDisplay(topics, original, 'es').message, spanish);
    assert.deepEqual(routerLogDisplay(topics, original, 'en'), { topics, message: original });
  }
  assert.equal(routerLogDisplay('ssld,error', cases[4][1], 'es').topics, 'servicio TLS, error');
});

test('registros de DNS estático y concesiones DHCP con espacios finales conservan sus originales', () => {
  const actor = 'api:operador@192.0.2.10/action:42';
  const cases = [
    ['system,info', `:Info: static dns entry added by ${actor} (*E = /ip dns static add name=prueba.invalid)`,
      `Información: ${actor} agregó una entrada DNS estática`],
    ['system,info', `:Info: static dns entry changed by ${actor} (/ip dns static set *E ttl=1d)`,
      `Información: ${actor} modificó una entrada DNS estática`],
    ['system,info', `:Info: static dns entry removed by ${actor} (/ip dns static remove *E)`,
      `Información: ${actor} eliminó una entrada DNS estática`],
    ['dhcp,info', ':Info: DHCP deassigned 192.0.2.10 for 02:01:02:03:04:05 ',
      'Información: DHCP retiró la concesión 192.0.2.10 de 02:01:02:03:04:05'],
    ['dhcp,info', ':Info: DHCP assigned 192.0.2.10 for 02:01:02:03:04:05 ',
      'Información: DHCP asignó 192.0.2.10 a 02:01:02:03:04:05'],
  ];
  for (const [topics, original, spanish] of cases) {
    assert.equal(routerLogDisplay(topics, original, 'es').message, spanish);
    assert.deepEqual(routerLogDisplay(topics, original, 'en'), { topics, message: original });
  }
});

test('Registros traduce historial y nuevas entradas, busca ambas versiones y permite ver el original', async () => {
  const doc = makeDoc(['logs', 'logSearch', 'logSeverity', 'toggleScroll', 'clearLogs',
    'logOriginal', 'logCountError', 'logCountWarning', 'logCountInfo', 'logCountDebug']);
  const events = new Map<string, (value: LogEntry | LogEntry[]) => void>();
  const socket = { on: (key: string, callback: (value: LogEntry | LogEntry[]) => void) => events.set(key, callback) };
  const entry: LogEntry = {
    ts: 1, time: '10:02:14', severity: 'info', topics: 'system,info,account',
    message: 'user <Admin> logged in from 192.0.2.50 via api',
  };
  withDocument(doc, () => initLogsPage(socket as unknown as Socket, () => true));
  events.get('logs:history')!([entry]);
  assert.match(doc.nodes.logs.innerHTML, /&lt;Admin&gt; inició sesión/);
  events.get('logs:new')!({ ...entry, message: entry.message.replace('logged in', 'logged out') });
  assert.match(doc.nodes.logs.innerHTML, /&lt;Admin&gt; cerró sesión/);

  doc.nodes.logSearch.value = 'logged in';
  doc.nodes.logSearch.fire('input');
  await wait(225);
  assert.match(doc.nodes.logs.innerHTML, /inició sesión/);
  assert.doesNotMatch(doc.nodes.logs.innerHTML, /cerró sesión/);
  doc.nodes.logOriginal.fire('click');
  assert.equal(doc.nodes.logOriginal.attributes['aria-pressed'], 'true');
  assert.match(doc.nodes.logs.innerHTML, /&lt;Admin&gt; logged in/);
  assert.doesNotMatch(doc.nodes.logs.innerHTML, /<Admin>/);
  doc.nodes.logSearch.value = 'cerró sesión';
  doc.nodes.logSearch.fire('input');
  await wait(225);
  assert.match(doc.nodes.logs.innerHTML, /&lt;Admin&gt; logged out/);
  assert.doesNotMatch(doc.nodes.logs.innerHTML, /logged in/);
});

test('la tarjeta del Panel traduce sin permitir que el original rompa el atributo', () => {
  const doc = makeDoc(['dc-logs']);
  const entry: LogEntry = {
    ts: 1, time: '10:02:14', topics: 'system,info,account', severity: 'info',
    message: 'user <Admin>" logged in from 192.0.2.50 via api',
  };
  withDocument(doc, () => {
    onLogsHistory([entry]);
    onLogsNew({ ...entry, message: entry.message.replace('logged in', 'logged out') });
  });
  assert.match(doc.nodes['dc-logs'].innerHTML, /title="\[system,info,account\] user &lt;Admin&gt;&quot; logged in/);
  assert.match(doc.nodes['dc-logs'].innerHTML, /El usuario &lt;Admin&gt;&quot; cerró sesión/);
  assert.doesNotMatch(doc.nodes['dc-logs'].innerHTML, /<Admin>/);
});


test('los dos formularios muestran en español rechazos del router y conservan el diagnóstico', () => {
  const cases = [
    ['Connection refused — check host and port', /Conexión rechazada/],
    ['Connection timed out after 8 seconds', /tiempo de espera de 8 segundos/],
    ['TLS certificate error — try enabling "Allow self-signed cert"', /certificado TLS/],
    ['Authentication failed — check username and password', /Falló la autenticación/],
    ['Vendor diagnostic <example>', /No se pudo conectar/],
  ] as const;
  for (const [raw, expected] of cases) {
    const modal = testResultMessage(false, '', raw);
    assert.match(modal.text, expected);
    assert.equal(modal.detail, raw);
    assert.deepEqual(setupTestResultText(false, '', raw), modal);
  }
  assert.deepEqual(testResultMessage(true, 'Router de prueba', ''),
    { text: '✓ Conectado - Router de prueba' });
});

test('los fallos de proveedores conservan el detalle y el texto original en inglés', () => {
  const cases = [
    ['HTTP 401 Unauthorized', /rechazó las credenciales/],
    ['535 5.7.8 Authentication failed', /SMTP requiere autenticación/],
    ['Get https://example.invalid: x509: certificate has expired or is not yet valid', /certificado del proveedor está vencido/],
    ['dial tcp 192.0.2.1:443: connect: connection refused', /establecer o mantener la conexión/],
  ] as const;
  for (const [raw, expected] of cases) {
    const translated = providerFailure(raw, 'Error del proveedor', 'es');
    assert.match(translated.text, expected);
    assert.equal(translated.detail, raw);
    assert.deepEqual(providerFailure(raw, 'Provider error', 'en'), { text: raw });
  }
});
