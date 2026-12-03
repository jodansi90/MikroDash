import assert from 'node:assert/strict';
import { test } from 'node:test';

import { alertDetail, alertTitle } from '../src/alertas-es';
import { initNotifications, panelHTML } from '../src/pages/notifications';
import { makeDoc, withDocument } from './dom-shim.js';
import type { Socket } from '../src/socket';
import type { AlertRow } from '../src/gen/payloads';

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (key: string) => key === 'mkd_ui_language' ? 'es' : null },
});

test('translates built-in alert types and messages while retaining operational data', () => {
  assert.equal(alertTitle('router_offline', 'Router Offline'), 'Router desconectado');
  assert.equal(alertDetail('router_offline', 'The router is not responding'), 'El router no responde');
  assert.equal(alertDetail('interface_down', 'WAN went down'), 'WAN se desconectó');
  assert.equal(alertDetail('ping_loss', 'Ping loss to 1.1.1.1 is 18% (at or above 15% for 4 s)'),
    'Pérdida de ping hacia 1.1.1.1: 18 % (al menos 15 % durante 4 s)');
  assert.equal(alertDetail('domain_routing_down', 'No active route in vpn for traffic to to_vpn'),
    'No hay ruta activa en vpn para el tráfico hacia to_vpn');
  assert.equal(alertDetail('bgp_hold_timer_warning', 'AS-test: hold-time=8s, keepalive=0'),
    'AS-test: tiempo de espera de 8 s, intervalo de mantenimiento de 0 s');
  assert.equal(alertDetail('routeros_updated', 'RouterOS is up to date (7.19)'), 'RouterOS está al día (7.19)');
  assert.equal(alertDetail('host_down', 'NetWatch host WAN is reachable again (the router saw it return at 2026-12-02 22:06:10)'),
    'El destino de NetWatch WAN volvió a responder. Fecha y hora en el router: 2026-12-02 10:06:10 p. m.');
  assert.equal(alertTitle('router_offline', 'Router Offline', 'en'), 'Router Offline');
  assert.equal(alertDetail('router_offline', 'The router is not responding', 'en'), 'The router is not responding');
  assert.equal(alertTitle('vendor_thing', 'Vendor event'), 'Vendor event');
  assert.equal(alertDetail('router_offline', 'external diagnostic message'), 'external diagnostic message');
});

test('notification bell presents stored alert in Spanish and escapes values', () => {
  const row: AlertRow = {
    id: 1, routerId: 'a', routerName: 'Ruta de pruebas', alertType: 'interface_down',
    label: 'Interface Down', subject: '<WAN>', detail: '<WAN> went down', firedAt: 0,
    resolvedAt: null, acknowledgedAt: null, acknowledgedBy: null,
  };
  const html = panelHTML([row], 120000);
  assert.match(html, /Interfaz desconectada/);
  assert.match(html, /&lt;WAN&gt; se desconectó/);
  assert.match(html, /title="&lt;WAN&gt; went down"/);
  assert.match(html, /Hace 2 min/);
  assert.match(html, /Confirmar/);
  assert.doesNotMatch(html, /<WAN>|Interface Down|>[^<]*went down/);
});

test('la campana muestra en español los avisos al borrar alertas', async (t) => {
  t.mock.method(globalThis, 'setTimeout', () => undefined);
  t.mock.method(globalThis, 'fetch', async () => new Response('{"ok":false}', { status: 403 }));
  const doc = makeDoc(['notifClearBtn', 'notifToggleBtn', 'notifPanel', 'notifList']);
  const socket = { on: () => {} } as unknown as Socket;
  let router = '';
  withDocument(doc, () => initNotifications(socket, () => router));

  const clear = doc.nodes.notifClearBtn;
  clear.fire('click');
  assert.equal(clear.textContent, 'Sin router');

  router = 'router-de-prueba';
  clear.fire('click');
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(clear.textContent, 'No se pudo borrar');
  assert.equal(clear.disabled, false);
});
