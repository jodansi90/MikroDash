// Zero-touch provisioning's markup, as pure functions: the Devices page's
// Provisioning section and its cards, the wizards' steps, the script panel
// and Settings → Provisioning's status. `ztp.ts` wires them.

import { uiText as pilotText } from '../language';
import { esc, pill } from '../dom';
import type { PillTone } from '../palette';
import { fieldHtml } from '../form';
import type { ZTPBatchView, ZTPDeviceView, ZTPPayload, ZTPStatus } from '../gen/payloads';
import { valuesGrid, type RouterOpt } from './config-management-deploy';
import type { VarDef } from './config-management-editor';

/** Each state as a person reads it, and its pill. */
export const STATE: Record<string, { word: string; tone: PillTone; hint: string }> = {
  awaiting: { word: 'Waiting for device', tone: 'rx',
    hint: pilotText('Run its script on the router. It calls home within a minute of running it.', "Ejecuta el script en el router. Este se conectará a MikroDash en menos de un minuto.") },
  pending: { word: 'Not yet provisioned', tone: 'warn',
    hint: pilotText('It called home without being expected. Onboard it to add it to the fleet, or reject it.', "El dispositivo se conectó sin estar previsto. Incorpóralo para añadirlo a la flota o recházalo.") },
  enrolled: { word: 'Onboarding', tone: 'alt', hint: pilotText('Connecting to it through its tunnel.', "Conectando mediante su túnel.") },
  provisioning: { word: 'Applying its template', tone: 'alt', hint: pilotText('Deploying through Config Management.', "Desplegando desde Gestión de configuración.") },
  provisioned: { word: 'Provisioned', tone: 'tx', hint: '' },
  failed: { word: 'Provisioning failed', tone: 'err', hint: '' },
  rejected: { word: 'Rejected', tone: 'muted', hint: pilotText('It can no longer reach this MikroDash.', "Ya no puede conectarse a este MikroDash.") },
};

/** The devices the section shows: every one not yet a working router. A
 *  provisioned device is on the Devices grid like any other router. */
export function sectionDevices(p: ZTPPayload): ZTPDeviceView[] {
  const order = ['pending', 'failed', 'enrolled', 'provisioning', 'awaiting', 'rejected'];
  return p.devices.filter((d) => d.state !== 'provisioned')
    .sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || b.createdAt - a.createdAt);
}

/** "in 6 days", "3 minutes ago": near times in words, from `now`. */
export function relTime(ms: number, now: number): string {
  if (!ms) return '';
  const d = ms - now, a = Math.abs(d);
  const [n, unit] = a < 90e3 ? [0, ''] : a < 90 * 60e3 ? [Math.round(a / 60e3), 'minute']
    : a < 36 * 3600e3 ? [Math.round(a / 3600e3), 'hour'] : [Math.round(a / 86400e3), 'day'];
  if (!unit) return d > 0 ? pilotText('in a moment', "en un momento") : 'just now';
  const s = n + ' ' + unit + (n === 1 ? '' : 's');
  return d > 0 ? 'in ' + s : s + ' ago';
}

const btn = (act: string, id: string, label: string, cls = 'sbtn-ghost'): string =>
  '<button class="sbtn ' + cls + ' ztp-btn" type="button" data-ztp-act="' + act + '" data-ztp-id="' + esc(id) + '">' +
  label + '</button>';

/** One device's card. */
export function deviceCard(d: ZTPDeviceView, now: number): string {
  const s = STATE[d.state] ?? { word: d.state, tone: 'muted', hint: '' };
  const mode = d.mode === 'local' ? 'Local' : d.mode === 'remote' ? 'Remote' : pilotText('Called home', "Conexión entrante");
  const facts: [string, string][] = [];
  if (d.serial) facts.push([pilotText('Serial', "Número de serie"), d.serial]);
  if (d.model) facts.push(['Model', d.model]);
  if (d.version) facts.push(['RouterOS', d.version]);
  if (d.identity && d.identity !== d.label) facts.push(['Identity', d.identity]);
  if (d.tunnelIp) facts.push([pilotText('Tunnel', "Túnel"), d.tunnelIp]);
  else if (d.source) facts.push([pilotText('From', "Origen"), d.source]);
  if (d.batchName) facts.push(['Script', d.batchName]);
  if (d.state === 'awaiting' && d.expiresAt) {
    facts.push([d.expiresAt < now ? pilotText('Expired', "Venció") : 'Expires', relTime(d.expiresAt, now)]);
  }
  if (d.firstSeen) facts.push([pilotText('First seen', "Primera conexión"), relTime(d.firstSeen, now)]);

  let actions = '';
  switch (d.state) {
    case 'pending':
      actions = btn('onboard', d.id, 'Onboard', 'sbtn-primary') + btn('reject', d.id, 'Reject', 'sbtn-danger');
      break;
    case 'awaiting':
      actions = btn('regenerate', d.id, 'New script') + btn('delete', d.id, 'Remove');
      break;
    case 'failed':
      actions = btn('retry', d.id, 'Try again', 'sbtn-primary') + btn('delete', d.id, 'Remove');
      break;
    case 'rejected':
      actions = btn('delete', d.id, 'Forget');
      break;
  }
  const busy = d.state === 'enrolled' || d.state === 'provisioning';
  const title = d.label || d.identity || d.serial || 'Unnamed device';
  return '<div class="ztp-card state-' + esc(d.state) + '">' +
    '<div class="ztp-card-head"><div class="ztp-card-name">' + esc(title) + '</div>' +
    '<span class="pill pill-' + s.tone + '">' + (busy ? '<span class="ztp-spin" aria-hidden="true"></span>' : '') +
    esc(s.word) + '</span></div>' +
    '<div class="ztp-card-mode">' + pill(mode, 'muted') + '</div>' +
    (d.error ? '<div class="ztp-card-err">' + esc(d.error) + '</div>' : s.hint ? '<div class="ztp-card-hint">' + esc(s.hint) + '</div>' : '') +
    (facts.length ? '<dl class="ztp-facts">' + facts.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join('') + '</dl>' : '') +
    (d.runId ? '<div class="ztp-card-hint">Its deploy is in Config Management → History.</div>' : '') +
    (actions ? '<div class="ztp-card-actions">' + actions + '</div>' : '') + '</div>';
}

/** The Devices page's Provisioning section: its count and its cards, or '' when
 *  no device is on its way in. An empty section used to explain itself while
 *  provisioning was on; it was a permanent paragraph above the fleet, and the
 *  Add device button beside the search says the same thing. */
export function sectionHtml(p: ZTPPayload, now: number): string {
  const list = sectionDevices(p);
  const pending = list.filter((d) => d.state === 'pending').length;
  if (!list.length) return '';
  return '<div class="ztp-sec-head"><span class="ztp-sec-title">Provisioning</span>' +
    '<span class="card-badge active-blue">' + list.length + '</span>' +
    (pending ? '<span class="ztp-sec-note">' + pending + (pending === 1 ? pilotText(' device is', " dispositivo pendiente") : ' devices are') +
      ' waiting to be onboarded</span>' : '') + '</div>' +
    '<div class="ztp-grid">' + list.map((d) => deviceCard(d, now)).join('') + '</div>';
}

/** The LAN address to suggest for a local device: the browser's own origin,
 *  unless that is this machine's loopback, which a router can never reach.
 *  Found in the live test, where a browser on the MikroDash host was offered
 *  http://localhost:3081. */
export function lanSuggestion(origin: string, hostname: string): string {
  return /^(localhost|127\.|\[?::1\]?$)/.test(hostname) ? '' : origin;
}

/** Why a remote device cannot be added yet, or ''. */
export function remoteBlocked(s: ZTPStatus): string {
  if (!s.enabled) return pilotText('Switch provisioning on in Settings → Provisioning first.', "Activa primero el aprovisionamiento en Configuración → Aprovisionamiento.");
  if (!s.up) return pilotText('Provisioning is switched on but not running', "El aprovisionamiento está habilitado, pero el servicio está detenido") + (s.error ? ': ' + s.error : '.');
  if (!s.endpoint) return pilotText('Set the address routers reach this MikroDash on, in Settings → Provisioning.', "Define la dirección por la que los routers se conectan a MikroDash en Configuración → Aprovisionamiento.");
  return '';
}

/** Step 1 of Add device: two choices. */
export function whereStep(mode: string, s: ZTPStatus): string {
  const blocked = remoteBlocked(s);
  const card = (m: string, title: string, lines: string, off = ''): string =>
    '<label class="ztp-choice' + (mode === m ? ' is-on' : '') + (off ? ' is-off' : '') + '">' +
    '<input type="radio" name="ztpMode" value="' + m + '"' + (mode === m ? ' checked' : '') + (off ? ' disabled' : '') + '>' +
    '<span class="ztp-choice-title">' + title + '</span><span class="ztp-choice-text">' + lines + '</span>' +
    (off ? '<span class="ztp-choice-off">' + esc(off) + '</span>' : '') + '</label>';
  return '<p class="ztp-lead">Where will this router be?</p><div class="ztp-choices">' +
    card('remote', 'Remote', 'Anywhere with internet, behind NAT too. It connects over a WireGuard tunnel.', blocked) +
    card('local', 'Local', 'On a network this MikroDash can reach directly. No tunnel needed.') + '</div>';
}

export interface DeviceForm { label: string; serial: string; siteIds: string[]; days: number; lanUrl: string }
export interface SiteOpt { id: string; name: string }

export const SERIAL_RE = /^[A-Za-z0-9+/=._-]{0,64}$/;

/** Why the device step is incomplete, or ''. */
export function deviceProblem(f: DeviceForm, mode: string): string {
  if (!f.label.trim()) return pilotText('Give it a name', "Asigna un nombre");
  if (f.label.trim().length > 64) return pilotText('The name is longer than 64 characters', "El nombre supera los 64 caracteres");
  if (!SERIAL_RE.test(f.serial.trim())) return pilotText('A serial number is letters, digits and . _ - / + =', "El número de serie admite letras, dígitos y los signos . _ - / + =");
  if (mode === 'local' && !/^https?:\/\/[^\s/?#]+\/?$/.test(f.lanUrl.trim())) {
    return 'Give the address the router reaches this MikroDash on, like http://192.168.88.10:3081';
  }
  return '';
}

/** Step 2: what the device is called, and where it belongs. */
export function deviceStep(f: DeviceForm, mode: string, sites: SiteOpt[], facts?: ZTPDeviceView): string {
  const known = facts ? '<dl class="ztp-facts ztp-facts-wide">' + ([
    [pilotText('Serial', "Número de serie"), facts.serial], ['Model', facts.model], ['RouterOS', facts.version], ['Identity', facts.identity],
    [pilotText('Called from', "Conectado desde"), facts.source], ['Script', facts.batchName],
  ] as [string, string][]).filter(([, v]) => v).map(([k, v]) => '<dt>' + k + '</dt><dd>' + esc(v) + '</dd>').join('') +
    '</dl>' : '';
  // The serial's help carries <code>, so its help line is written here rather
  // than through fieldHtml, which escapes help as text. Same three children.
  const serial = '<div class="ff"><label class="sform-label" for="ztpSerial">Serial number</label>' +
    '<input id="ztpSerial" class="sform-input" maxlength="64" autocomplete="off" value="' + esc(f.serial) +
    '" placeholder="HF1234567AB"><div class="ff-help">Optional. Only this router can then use the script ' +
    '(<code>/system routerboard print</code>).</div></div>';
  return known + '<div class="ff-grid">' +
    fieldHtml({ id: 'ztpLabel', label: pilotText('Name', "Nombre"), required: true },
      '<input id="ztpLabel" class="sform-input" maxlength="64" autocomplete="off" value="' + esc(f.label) +
      '" placeholder="Branch office router">') +
    (facts ? '' : serial) +
    (mode === 'local' ? fieldHtml({ id: 'ztpLanUrl', label: pilotText('This MikroDash, as the router reaches it', "Dirección local de MikroDash"), required: true,
      help: pilotText('The router calls home here, and its API user accepts logins from this address only.', "El router se conecta a esta dirección y su cuenta de API solo admite conexiones desde allí.") },
      '<input id="ztpLanUrl" class="sform-input" autocomplete="off" value="' + esc(f.lanUrl) +
      '" placeholder="http://192.168.88.10:3081">') : '') +
    (facts ? '' : fieldHtml({ id: 'ztpDays', label: pilotText('The script works for', "Vigencia del script") },
      '<select id="ztpDays" class="sform-input">' + [1, 7, 30, 90].map((n) => '<option value="' + n + '"' +
        (f.days === n ? ' selected' : '') + '>' + n + (n === 1 ? ' day' : pilotText(' days', " días")) + '</option>').join('') +
      '</select>')) +
    (sites.length ? fieldHtml({ label: 'Sites', full: true },
      '<div class="ff-multi">' +
      sites.map((s) => '<label><input type="checkbox" data-ztp-site="' + esc(s.id) + '"' +
        (f.siteIds.includes(s.id) ? ' checked' : '') + '>' + esc(s.name) + '</label>').join('') + '</div>') : '') +
    '</div>';
}

export interface TemplateOpt { id: string; name: string; description: string; canned: boolean }
export interface Finding { level: string; code: string; line?: number; message: string }
/** A template, opened for the wizard. */
export interface OpenTemplate { id: string; defs: VarDef[]; findings: Finding[] }

/** The checks that need an OK, one per code: the server accepts by code, since
 *  line numbers are not known until the device's own preview. */
export function ackCodes(findings: Finding[]): Finding[] {
  const seen = new Set<string>();
  return findings.filter((f) => f.level === 'ack' && !seen.has(f.code) && seen.add(f.code));
}

/** Why the configuration step is incomplete, or ''. */
export function configProblem(tpl: OpenTemplate | null, chosen: string, values: Record<string, string>,
  acked: Set<string>): string {
  if (!chosen) return '';
  if (!tpl || tpl.id !== chosen) return pilotText('Opening the template…', "Abriendo la plantilla…");
  if (tpl.findings.some((f) => f.level === 'refuse')) return pilotText('This template cannot be applied on arrival', "La plantilla no se puede aplicar al conectarse el router");
  for (const d of tpl.defs) {
    if (d.required && !(values[d.name] ?? d.default ?? '').trim()) return 'Fill in ' + (d.label || d.name);
  }
  if (ackCodes(tpl.findings).some((f) => !acked.has(f.code))) return pilotText('Tick OK on every check that needs it', "Marca la casilla de cada comprobación que requiera confirmación");
  return '';
}

/** A credential profile the wizard can offer. */
export interface CredOpt { id: string; name: string; username: string; isDefault: boolean }

/**
 * The credential picker.
 *
 * ── THE DEFAULT IS PRE-SELECTED, NOT PRE-APPLIED ───────────────────────────
 *
 * `chosen` arrives already set to the default profile, so the common case is
 * one the operator does not have to think about - but it is a SELECT, visible
 * and changeable, rather than something applied silently. An account appearing
 * on a device because a box the operator never saw was ticked is the thing to
 * avoid.
 *
 * None is always offered and is what shows when no default is set.
 */
export function credPick(creds: CredOpt[], chosen: string): string {
  if (!creds.length) return '';
  return fieldHtml({ id: 'ztpCred', label: 'Credential',
    help: pilotText('A login for people, created on the device when it arrives. MikroDash keeps its own.', "Crea una cuenta de usuario en el dispositivo cuando se conecta. MikroDash conserva su propia cuenta.") },
  '<select id="ztpCred" class="sform-input"><option value="">None: no extra account</option>' +
    creds.map((c) => '<option value="' + esc(c.id) + '"' + (c.id === chosen ? ' selected' : '') + '>' +
      esc(c.name) + ' (' + esc(c.username) + ')' + (c.isDefault ? ' - default' : '') +
      '</option>').join('') + '</select>');
}

/** Step 3: a template to apply on arrival, its settings and its checks. */
export function configStep(templates: TemplateOpt[], chosen: string, tpl: OpenTemplate | null, label: string,
  values: Record<string, string>, acked: Set<string>, reveal: boolean,
  creds: CredOpt[] = [], cred = ''): string {
  const pick = fieldHtml({ id: 'ztpTpl', label: pilotText('Apply on arrival', "Aplicar a la llegada"),
    help: pilotText('A Config Management template, deployed on arrival with a restore point and auto-revert.', "Plantilla de Gestión de configuración que se aplica al conectar, con un punto de restauración y reversión automática.") },
  '<select id="ztpTpl" class="sform-input"><option value="">Nothing: just add it to the fleet</option>' +
    templates.map((t) => '<option value="' + esc(t.id) + '"' + (t.id === chosen ? ' selected' : '') + '>' +
      esc(t.name) + (t.canned ? ' (built in)' : '') + '</option>').join('') + '</select>');
  // APPENDED TO `pick` ITSELF rather than to each return below: this function
  // has three exits and a credential that appeared on only one of them would be
  // a setting that vanishes when a template is chosen.
  const head = '<div class="ff-grid">' + pick + credPick(creds, cred) + '</div>';
  if (!chosen) return head;
  if (!tpl || tpl.id !== chosen) return head + '<div class="ztp-help">Opening the template…</div>';
  const one: RouterOpt[] = [{ id: 'device', label: label || 'This device' }];
  const grid = valuesGrid(tpl.defs, one, { device: values }, reveal);
  const refused = tpl.findings.filter((f) => f.level === 'refuse');
  const acks = ackCodes(tpl.findings);
  const notes = tpl.findings.filter((f) => f.level !== 'ack' && f.level !== 'refuse');
  return head + '<div class="ztp-sub">Settings</div>' + grid +
    (refused.length ? '<div class="cfg-banner is-bad">' + refused.map((f) => esc(f.message)).join('<br>') + '</div>' : '') +
    (acks.length ? '<div class="ztp-sub">Checks that need your OK</div><ul class="cfg-findings">' + acks.map((f) =>
      '<li class="cfg-finding cfg-lvl-ack"><label class="cfg-ack"><input type="checkbox" data-ztp-ack="' + esc(f.code) +
      '"' + (acked.has(f.code) ? ' checked' : '') + '> OK</label><span class="cfg-finding-msg">' + esc(f.message) +
      '</span></li>').join('') + '</ul>' : '') +
    (notes.length ? '<details class="ztp-notes"><summary>' + notes.length + ' more ' +
      (notes.length === 1 ? 'note' : 'notes') + '</summary><ul class="cfg-findings">' + notes.map((f) =>
      '<li class="cfg-finding cfg-lvl-' + esc(f.level) + '"><span class="cfg-finding-msg">' + esc(f.message) +
      '</span></li>').join('') + '</ul></details>' : '');
}

/** What the server answers when it makes a script. */
export interface ScriptResult { script: string; filename: string; expiresAt: number }

/** The command that runs a script once the file is on the router. */
export const importCommand = (filename: string): string => '/import file-name=' + filename;

/** The script, how to run it, and when it stops working. */
export function scriptPanel(r: ScriptResult, now: number, what: string): string {
  return '<div class="ztp-script-head"><div><strong>' + esc(r.filename) + '</strong><div class="ztp-help">' + esc(what) +
    pilotText(' It stops working ', " Dejará de funcionar ") + esc(relTime(r.expiresAt, now)) + '.</div></div><div class="ztp-script-btns">' +
    '<button class="sbtn sbtn-ghost" type="button" data-ztp-copy>Copy</button>' +
    '<button class="sbtn sbtn-primary" type="button" data-ztp-download>Download</button></div></div>' +
    '<pre class="ztp-script" tabindex="0">' + esc(r.script) + '</pre>' +
    '<ol class="ztp-steps"><li>Upload <strong>' + esc(r.filename) + '</strong> to the router: drag it into WinBox\'s ' +
    'Files window, or use the Files page here.</li><li>In a terminal on the router, run <code>' +
    esc(importCommand(r.filename)) + '</code>.</li><li>Or paste the whole script into the terminal instead.</li></ol>' +
    '<div class="cfg-banner is-warn">This script is shown once and holds a secret. Keep it like a password; if it ' +
    'is lost, make a new one, which also stops this one working.</div>';
}

/** Settings → Provisioning's status line. */
export function statusLine(s: ZTPStatus): string {
  if (!s.enabled) return pill('Off', 'muted') + pilotText(' Routers cannot call home.', " Los routers no pueden conectarse al servidor.");
  if (!s.up) return pill('Not running', 'err') + ' ' + esc(s.error || 'Save to start it.');
  return pill('Running', 'tx') + pilotText(' Listening on UDP ', " Escuchando en el puerto UDP ") + s.port + ' · ' +
    s.peers + (s.peers === 1 ? ' peer' : ' peers') + ', ' + s.handshakes + pilotText(' seen in the last 3 minutes', " negociaciones en los últimos 3 minutos");
}

/** Settings → Provisioning's generic scripts. */
export function batchRows(batches: ZTPBatchView[], now: number): string {
  if (!batches.length) return '<tr><td colspan="4" class="ztp-help">No generic scripts yet.</td></tr>';
  return batches.map((b) => '<tr><td>' + esc(b.name) + '</td><td>' +
    (b.revokedAt ? pill('Revoked', 'muted')
      : b.live ? pill('Live', 'tx') + ' <span class="ztp-help">expires ' +
        esc(relTime(b.expiresAt, now)) + '</span>'
        : pill('Expired', 'muted')) + '</td><td>' + b.devices + '</td><td>' +
    (b.live ? '<button class="sbtn sbtn-danger ztp-btn" type="button" data-ztp-revoke="' + esc(b.id) + '">Revoke</button>' : '') +
    '</td></tr>').join('');
}
