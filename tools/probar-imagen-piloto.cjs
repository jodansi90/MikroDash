const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const { chromium } = require('playwright-core');
const listen = process.argv[2];
const logfile = process.argv[3];

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN, headless: true });
  const errors = [];
  try {
    const context = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'America/Bogota' });
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      return url.hostname === '127.0.0.1' ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(listen + '/login');
    await page.waitForSelector('#setupView, #firstRunView', { state: 'visible', timeout: 10000 });
    await page.waitForFunction(() => document.documentElement.lang === 'es-CO');
    assert.match(await page.locator('#setupBtn').innerText(), /Crear cuenta/);
    assert.equal(await page.locator('#setupPass2').getAttribute('placeholder'), 'Confirmar contraseña');
    await page.locator('#loginLanguage').selectOption('en');
    await page.waitForFunction(() => document.documentElement.lang === 'en' && document.querySelector('#loginLanguage')?.value === 'en');
    assert.equal(await page.locator('#setupBtn').innerText(), 'Create Account');
    await page.locator('#loginLanguage').selectOption('es');
    await page.waitForFunction(() => document.documentElement.lang === 'es-CO');
    await page.waitForSelector('#setupCode', { state: 'visible' });
    const code = fs.readFileSync(logfile, 'utf8').match(/Setup code: ([A-Z0-9]{4}(?:-[A-Z0-9]{4}){2})/)?.[1];
    assert.ok(code);
    const password = crypto.randomBytes(18).toString('hex');
    await page.locator('#setupCode').fill(code);
    await page.locator('#setupUser').fill('piloto');
    await page.locator('#setupPass').fill(password);
    await page.locator('#setupPass2').fill(password);
    await page.locator('#setupBtn').click();
    await page.locator('#loginBtn').waitFor({ state: 'visible' });
    await page.locator('#loginPass').fill(password);
    await page.locator('#loginBtn').click();
    await page.waitForURL(url => !url.pathname.startsWith('/login'), { timeout: 15000 });
    if (process.env.CHECK_DIAGNOSTICS === 'true') {
      const scenarios = [
        ['Connection refused — check host and port', 'Conexión rechazada'],
        ['Connection timed out after 8 seconds', 'tiempo de espera de 8 segundos'],
        ['TLS certificate error — try enabling "Allow self-signed cert"', 'certificado TLS'],
        ['Authentication failed — check username and password', 'Falló la autenticación'],
      ];
      await page.locator('#setupHost').fill('192.0.2.1');
      for (const [raw, spanish] of scenarios) {
        const route = '**/api/routers/test';
        await page.route(route, response => response.fulfill({ json: { ok: false, error: raw } }), { times: 1 });
        await page.locator('#setupTestBtn').click();
        const result = page.locator('#setupTestResult');
        const detail = result.getByRole('button', { name: 'Ver detalle técnico' });
        await detail.waitFor();
        assert.ok((await result.innerText()).includes(spanish));
        assert.ok(!(await result.innerText()).includes(raw));
        assert.equal(await detail.getAttribute('aria-expanded'), 'false');
        await detail.click();
        assert.ok((await result.innerText()).includes(raw));
      }
      console.log('Diagnósticos simulados: rechazo de conexión, tiempo de espera, TLS y autenticación.');
    }
    const created = await page.request.post(listen + '/api/routers', {
      headers: { Origin: listen },
      data: { label: 'Router simulado', host: '127.0.0.1', port: 1, username: 'simulado', password: 'simulado', reporting: false },
    });
    assert.equal(created.status(), 200, await created.text());
    const router = (await created.json()).router.id;
    execFileSync('python3', ['-c', `
import sqlite3, sys, datetime
db, router = sys.argv[1:]
with sqlite3.connect(db, timeout=15) as conn:
    for hour in (6, 18):
        ts=int(datetime.datetime(2026, 12, 1, hour, 30, tzinfo=datetime.timezone.utc).timestamp()*1000)
        conn.execute('INSERT INTO ping_samples (router_id,target,rtt_ms,loss_pct,ts) VALUES (?,?,?,?,?)',
                     (router,'192.0.2.1',24,0,ts))
    conn.execute('INSERT INTO alert_events (router_id,alert_type,subject,detail,fired_at) VALUES (?,?,?,?,?)',
                 (router,'interface_down','WAN-prueba','WAN-prueba went down',ts))
`, process.argv[4], router]);
    await page.goto(listen + '/settings');
    await page.waitForSelector('#page-settings', { state: 'attached' });
    await page.locator('#page-settings [data-tab="appearance"]').click();
    assert.equal(await page.locator('#appearanceLanguage').inputValue(), 'es');
    assert.equal(await page.locator('label[for="appearanceLanguage"]').textContent(), 'Idioma');
    await page.locator('#appearanceLanguage').selectOption('en');
    await page.waitForFunction(() => document.documentElement.lang === 'en');
    assert.equal(await page.locator('label[for="appearanceLanguage"]').textContent(), 'Language');
    await page.locator('#page-settings [data-tab="appearance"]').click();
    await page.locator('#appearanceLanguage').selectOption('es');
    await page.waitForFunction(() => document.documentElement.lang === 'es-CO');
    await page.goto(listen + '/reports');
    await page.waitForFunction(() => document.documentElement.lang === 'es-CO' && document.getElementById('rptLoadBtn')?.textContent === 'Cargar');
    assert.match(await page.locator('#page-reports').textContent(), /Exportar PDF/);
    const exp = new URL(listen + '/api/reports/ping/export');
    exp.search = new URLSearchParams({ routerId: router, from: String(Date.UTC(2026, 11, 1, 6)), to: String(Date.UTC(2026, 11, 2, 22)), format: 'csv' });
    const english = await page.request.get(exp.href);
    assert.equal(english.status(), 200);
    assert.match(await english.text(), /^ts,target,rtt_ms,loss_pct/);
    exp.searchParams.set('lang', 'es');
    const spanish = await page.request.get(exp.href);
    assert.equal(spanish.status(), 200);
    const csv = await spanish.text();
    assert.match(csv, /^Fecha y hora,Destino/);
    assert.match(csv, /a\. m\./);
    assert.match(csv, /p\. m\./);
    const alertUrl = new URL(exp.href);
    alertUrl.pathname = '/api/reports/alerts/export';
    const alert = await page.request.get(alertUrl.href);
    assert.equal(alert.status(), 200);
    assert.match(await alert.text(), /Interfaz desconectada[\s\S]*WAN-prueba se desconectó/);
    exp.searchParams.set('format', 'pdf');
    const pdf = await page.request.get(exp.href);
    assert.equal(pdf.status(), 200);
    assert.match(pdf.headers()['content-type'], /application\/pdf/);
    const pdfBytes = await pdf.body();
    assert.equal(pdfBytes.subarray(0, 5).toString(), '%PDF-');
    const words = execFileSync('pdftotext', ['-layout', '-', '-'], { input: pdfBytes, encoding: 'utf8' });
    assert.match(words, /Informe.*ping/i);
    assert.match(words, /a\. m\./);
    assert.match(words, /p\. m\./);
    assert.deepEqual(errors, []);
    console.log('Imagen GHCR: inicio de sesión, selector persistente, alerta en español y PDF/CSV con a. m. y p. m. Sin errores de JavaScript.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
