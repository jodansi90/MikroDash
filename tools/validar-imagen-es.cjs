const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const path = require('node:path');

const root = process.env.QA_DIR;
const base = process.env.BASE_URL;
const { chromium } = require(path.join(root, 'node_modules/playwright'));

const reports = [
  ['ping', 'Ping', 'Fecha y hora,Destino', 'Informe de estabilidad de ping', '192.0.2.1'],
  ['traffic', 'Traffic', 'Fecha y hora,Interfaz', 'Informe de historial de tráfico', 'ether-ficticia'],
  ['bandwidth', 'Bw', 'Fecha y hora,Interfaz', 'Informe de uso de ancho de banda', 'ether-ficticia'],
  ['alerts', 'Alert', 'Activación,Tipo', 'Informe de alertas', 'WAN-prueba se desconectó'],
  ['connectivity', 'Conn', 'Fecha y hora,Estado', 'Informe de conectividad', 'En curso'],
];

async function verify() {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ timezoneId: 'America/Bogota' });
    await context.route('**/*', route =>
      new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.goto(base + '/login');

    // The Go logger writes to the container's stderr.
    const fullLog = execFileSync('sh', ['-c', 'docker logs mikrodash-es-qa 2>&1']).toString();
    const code = fullLog.match(/Setup code: ([A-Z0-9]{4}(?:-[A-Z0-9]{4}){2})/)?.[1];
    assert.ok(code, 'No se recibió código de alta');
    const password = randomBytes(18).toString('hex');
    await page.locator('#setupCode').fill(code);
    await page.locator('#setupUser').fill('piloto');
    await page.locator('#setupPass').fill(password);
    await page.locator('#setupPass2').fill(password);
    await page.locator('#setupBtn').click();
    await page.locator('#loginPass').fill(password);
    await page.locator('#loginBtn').click();
    await page.waitForURL(url => url.pathname !== '/login');

    const created = await page.request.post(base + '/api/routers', {
      headers: { Origin: base },
      data: { label: 'Router ficticio', host: '127.0.0.1', port: 1, username: 'simulado', password: 'simulado', reporting: false },
    });
    assert.equal(created.status(), 200, await created.text());
    const router = (await created.json()).router.id;
    const day = new Date().toISOString().slice(0, 10);
    const midnight = Date.parse(day + 'T00:00:00Z') - 86400000;
    const clientHour = Math.floor(Date.now() / 3600000) * 3600000 - 3600000;
    execFileSync('python3', ['-c', `
import sqlite3, sys
db, router, midnight, client_hour = sys.argv[1:]
midnight, client_hour = int(midnight), int(client_hour)
with sqlite3.connect(db, timeout=15) as conn:
    for hour in (6, 18):
        ts = midnight + (hour * 60 + 30) * 60000
        conn.execute('INSERT INTO ping_samples (router_id,target,rtt_ms,loss_pct,ts) VALUES (?,?,?,?,?)', (router,'192.0.2.1',24,0,ts))
        conn.execute('INSERT INTO traffic_samples (router_id,interface,rx_mbps,tx_mbps,ts) VALUES (?,?,?,?,?)', (router,'ether-ficticia',12,8,ts))
        conn.execute('INSERT INTO bandwidth_usage (router_id,interface,rx_mb,tx_mb,ts) VALUES (?,?,?,?,?)', (router,'ether-ficticia',30,10,ts))
        conn.execute('INSERT INTO alert_events (router_id,alert_type,subject,detail,fired_at) VALUES (?,?,?,?,?)', (router,'interface_down','WAN-prueba','WAN-prueba went down',ts))
        conn.execute('INSERT INTO connectivity_events (router_id,connected,ts) VALUES (?,?,?)', (router,int(hour==6),ts))
    for i, name in enumerate(('Equipo Boreal','Equipo Delta'), 11):
        ip = f'192.0.2.{i}'
        key = 'ip:' + ip
        conn.execute('INSERT INTO app_clients(router_id,client,ip,name,last_seen) VALUES(?,?,?,?,?)', (router,key,ip,name,client_hour))
        conn.execute('INSERT INTO app_client_usage VALUES(?,?,?,?,?,?,?)', (router,key,'netflix',client_hour,1000000,500000,7))
    conn.execute('INSERT INTO app_client_usage VALUES(?,?,?,?,?,?,?)', (router,'ip:192.0.2.11','teams',client_hour,200000,100000,6))
`, path.join(root, 'data/mikrodash.db'), router, String(midnight), String(clientHour)]);

    await page.goto(base + '/clients');
    await page.locator('#page-clients h3').getByText('Clientes', { exact: true }).waitFor();
    const clients = page.locator('#clientsTable');
    await clients.getByText('Todavía no hay tráfico de clientes en la última hora.').waitFor();
    await page.locator('[data-clientstab="day"]').click();
    await clients.getByText('Equipo Boreal').waitFor();
    assert.match(await clients.innerText(), /Equipo Delta/);
    assert.equal((await clients.innerText()).match(/3 min/g)?.length, 2);
    await page.locator('#clientsSearch').fill('Boreal');
    assert.equal(await clients.locator('[data-client]').count(), 1);
    await clients.getByText('Equipo Boreal').click();
    const apps = page.locator('#clientsAppsTable');
    await apps.getByText('Netflix').waitFor();
    await apps.getByText('Microsoft Teams').waitFor();
    assert.match(await page.locator('#clientsBar').innerText(), /Tiempo activo estimado 3 min/);
    await page.locator('[data-clientsview="categories"]').click();
    await apps.getByText('video en línea').waitFor();
    await apps.getByText('llamadas').waitFor();
    console.log('Clientes: listado, búsqueda, aplicaciones, categorías y minutos solapados verificados.');

    await page.goto(base + '/reports');
    const date = new Date(midnight).toISOString().slice(0, 10);
    await page.locator('#rptRouter').selectOption(router);
    await page.locator('#rptFrom').fill(date + 'T00:00');
    await page.locator('#rptTo').fill(date + 'T19:00');
    await page.locator('#rptLoadBtn').click();
    for (const [kind, prefix, header, title, value] of reports) {
      await page.locator('[data-rtab="' + kind + '"]').click();
      for (const format of ['Csv', 'Pdf']) {
        const link = page.locator('#rpt' + prefix + format + 'Link');
        const id = 'rpt' + prefix + format + 'Link';
        const from = String(midnight + 5 * 3600000);
        await page.waitForFunction(({ id, from }) => {
          const anchor = document.getElementById(id);
          return anchor?.getClientRects().length && new URL(anchor.href).searchParams.get('from') === from;
        }, { id, from });
        const url = new URL(await link.getAttribute('href'), base);
        assert.equal(url.searchParams.get('lang'), 'es');
        assert.equal(url.searchParams.get('from'), String(midnight + 5 * 3600000));
        const received = await page.request.get(url.href);
        assert.equal(received.status(), 200);
        const bytes = await received.body();
        const text = format === 'Pdf'
          ? execFileSync('pdftotext', ['-layout', '-', '-'], { input: bytes, encoding: 'utf8' })
          : bytes.toString('utf8');
        assert.ok(format === 'Pdf' ? text.includes(title) : text.startsWith(header), [kind, format, text]);
        assert.ok(text.includes(value), [kind, format, text]);
        assert.match(text, /a\.\s*m\./);
        assert.match(text, /p\.\s*m\./);
      }
      console.log(kind + ': PDF y CSV en español verificados desde los enlaces de Informes.');
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

verify().catch(error => { console.error(error); process.exitCode = 1; });
