/**
 * Sonda de validación real en navegador (F9) sobre Chrome vía DevTools Protocol.
 *
 * No añade dependencias: usa el WebSocket nativo de Node y el puerto de
 * depuración de Chrome. Comprueba la app de producción (`vite preview`) con un
 * backend FastAPI real y una base SQLite temporal, y crea ÚNICAMENTE datos
 * sintéticos etiquetados como prueba, en un perfil de Chrome temporal.
 *
 * Preparación (tres procesos):
 *   1. set "BAQUIANO_DB_PATH=%TEMP%\baquiano_f9_browser.db"
 *      python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
 *   2. npm run build && npm run preview -- --port 4180 --strictPort
 *   3. chrome --headless=new --remote-debugging-port=9333 --user-data-dir=%TEMP%\baquiano_f9_chrome
 *
 * Ejecución:
 *   set "BAQUIANO_APP=http://localhost:4180/" && node tests/_f9_browser_probe.mjs
 */

import { setTimeout as sleep } from 'node:timers/promises'
import { mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

const CDP_URL = process.env.BAQUIANO_CDP ?? 'http://127.0.0.1:9333'
const APP_URL = process.env.BAQUIANO_APP ?? 'http://localhost:4180/'
const API_URL = process.env.BAQUIANO_API ?? 'http://127.0.0.1:8000'
const SHOT_DIR = path.join(tmpdir(), 'baquiano_f9_shots')

const results = []
const consoleErrors = []

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail })
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

function info(message) {
  console.log(`     ${message}`)
}

async function waitFor(label, fn, { timeout = 15000, interval = 150 } = {}) {
  const start = Date.now()
  let last
  while (Date.now() - start < timeout) {
    try {
      const value = await fn()
      if (value) return value
      last = value
    } catch (err) {
      last = err
    }
    await sleep(interval)
  }
  throw new Error(`timeout esperando ${label} (último valor: ${JSON.stringify(last)})`)
}

/* ---------------------------- cliente CDP mínimo --------------------------- */

class Cdp {
  constructor(ws) {
    this.ws = ws
    this.nextId = 1
    this.pending = new Map()
    this.handlers = []
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data)
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        if (msg.error) reject(new Error(`${msg.error.message} (${JSON.stringify(msg.error.data ?? '')})`))
        else resolve(msg.result)
        return
      }
      if (msg.method) {
        for (const handler of this.handlers) handler(msg)
      }
    })
  }

  static async connect(url) {
    const ws = new WebSocket(url)
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true })
      ws.addEventListener('error', () => reject(new Error(`no se pudo abrir ${url}`)), { once: true })
    })
    return new Cdp(ws)
  }

  on(handler) {
    this.handlers.push(handler)
  }

  send(method, params = {}, sessionId) {
    const id = this.nextId++
    const payload = { id, method, params }
    if (sessionId) payload.sessionId = sessionId
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify(payload))
    })
  }
}

const version = await fetch(`${CDP_URL}/json/version`).then((r) => r.json())
const browser = await Cdp.connect(version.webSocketDebuggerUrl)
const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' })
const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true })

browser.on((msg) => {
  if (msg.sessionId !== sessionId) return
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails
    consoleErrors.push(`exception: ${d.exception?.description ?? d.text}`)
  }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    const text = msg.params.args
      .map((arg) => arg.value ?? arg.description ?? arg.unserializableValue ?? '')
      .join(' ')
    if (!/tile\.openstreetmap\.org|ERR_INTERNET_DISCONNECTED|Failed to load resource/i.test(text)) {
      consoleErrors.push(`console.error: ${text}`)
    }
  }
})

const send = (method, params) => browser.send(method, params, sessionId)

async function evaluate(expression, { awaitPromise = false } = {}) {
  const res = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise,
    userGesture: true,
  })
  if (res.exceptionDetails) {
    throw new Error(`EVAL ${res.exceptionDetails.exception?.description ?? res.exceptionDetails.text}`)
  }
  return res.result.value
}

async function waitReady() {
  await waitFor('readyState complete', async () =>
    (await evaluate('document.readyState')) === 'complete',
  )
  await waitFor('app montada', async () =>
    Boolean(await evaluate("document.querySelector('.brand h1')?.textContent === 'BAQUIANO'")),
  )
}

async function reload({ ignoreCache = false } = {}) {
  await send('Page.reload', { ignoreCache })
  await sleep(400)
  await waitReady()
}

async function setViewport(width, height, mobile) {
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile,
  })
}

async function setOffline(offline) {
  await send('Network.emulateNetworkConditions', {
    offline,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  })
}

async function click(selector, { index = 0, required = true } = {}) {
  const done = await evaluate(`(() => {
    const list = document.querySelectorAll(${JSON.stringify(selector)});
    const el = list[${index}];
    if (!el) return false;
    el.scrollIntoView({ block: 'center' });
    el.click();
    return true;
  })()`)
  if (!done && required) throw new Error(`no se encontró ${selector}[${index}]`)
  return done
}

async function clickText(selector, text) {
  const done = await evaluate(`(() => {
    const el = Array.from(document.querySelectorAll(${JSON.stringify(selector)}))
      .find((node) => (node.textContent || '').trim().includes(${JSON.stringify(text)}));
    if (!el) return false;
    el.scrollIntoView({ block: 'center' });
    el.click();
    return true;
  })()`)
  if (!done) throw new Error(`no se encontró ${selector} con texto "${text}"`)
}

async function text(selector) {
  return evaluate(
    `(() => { const el = document.querySelector(${JSON.stringify(selector)}); return el ? el.textContent.trim() : null })()`,
  )
}

async function count(selector) {
  return evaluate(`document.querySelectorAll(${JSON.stringify(selector)}).length`)
}

async function screenshot(name) {
  await mkdir(SHOT_DIR, { recursive: true })
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  const file = path.join(SHOT_DIR, name)
  await writeFile(file, Buffer.from(data, 'base64'))
  info(`captura: ${file}`)
  return file
}

const IDB_HELPER = `async function idbState() {
  return await new Promise((resolve, reject) => {
    const req = indexedDB.open('baquiano');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(['community_reports', 'report_media'], 'readonly');
      const reports = tx.objectStore('community_reports').getAll();
      const media = tx.objectStore('report_media').getAll();
      tx.oncomplete = () => resolve({
        version: db.version,
        stores: Array.from(db.objectStoreNames),
        reports: reports.result.map((r) => ({
          id: r.id, type: r.type, description: r.description,
          syncStatus: r.syncStatus, verificationStatus: r.verificationStatus,
          latitude: r.latitude, longitude: r.longitude,
        })),
        media: media.result.map((m) => ({
          reportId: m.reportId, size: m.size, mimeType: m.mimeType,
          width: m.width, height: m.height,
        })),
      });
    };
  });
}`

async function idbState() {
  return evaluate(`(async () => { ${IDB_HELPER}; return await idbState(); })()`, {
    awaitPromise: true,
  })
}

async function backendRows() {
  const response = await fetch(`${API_URL}/api/v1/reports?limit=100`)
  if (!response.ok) throw new Error(`backend ${response.status}`)
  const page = await response.json()
  return page.items
}

async function setTextarea(selector, value) {
  const ok = await evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
    setter.call(el, ${JSON.stringify(value)});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`)
  if (!ok) throw new Error(`no se encontró ${selector}`)
}

async function attachSyntheticPhoto() {
  return evaluate(
    `(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 320; canvas.height = 200;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#c0392b'; ctx.fillRect(0, 0, 320, 200);
      ctx.fillStyle = '#ffffff'; ctx.font = '20px sans-serif';
      ctx.fillText('PRUEBA F9', 90, 110);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      const file = new File([blob], 'prueba-f9.png', { type: 'image/png' });
      const input = document.querySelector('#report-photo');
      if (!input) return 'sin-input';
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return 'ok';
    })()`,
    { awaitPromise: true },
  )
}

console.log(`Chrome ${version.Browser} · app ${APP_URL} · api ${API_URL}\n`)
await send('Page.enable')
await send('Runtime.enable')
await send('Network.enable')
await setViewport(1440, 900, false)

/* ====================== A. ESCRITORIO Y FUNCIONALIDAD ====================== */

await send('Page.navigate', { url: APP_URL })
await waitReady()

// Estado limpio y determinista dentro del perfil temporal de Chrome.
await send('Storage.clearDataForOrigin', {
  origin: new URL(APP_URL).origin,
  storageTypes: 'indexeddb,cache_storage,service_workers,local_storage',
})
await reload()

const baselineRows = await backendRows()
info(`filas previas en el backend temporal: ${baselineRows.length}`)

const brand = await text('.brand h1')
check('A1. La aplicación inicia y muestra el título', brand === 'BAQUIANO', brand)

const mapOk = await evaluate(`(() => {
  const map = document.querySelector('.leaflet-container');
  if (!map) return { ok: false };
  return {
    ok: true,
    width: map.getBoundingClientRect().width,
    height: map.getBoundingClientRect().height,
    zoomControls: document.querySelectorAll('.leaflet-control-zoom').length,
    scale: document.querySelectorAll('.leaflet-control-scale').length,
    north: document.querySelectorAll('.baquiano-north-control').length,
    baseLayerBtn: document.querySelectorAll('.baquiano-baselayer-btn').length,
  };
})()`)
check(
  'A2. El mapa Leaflet se monta con controles, escala y norte',
  mapOk.ok && mapOk.width > 600 && mapOk.height > 300 &&
    mapOk.zoomControls === 1 && mapOk.scale === 1 && mapOk.north === 1 && mapOk.baseLayerBtn === 1,
  JSON.stringify(mapOk),
)

const dataLoaded = await waitFor('carga de datos OSM', async () => {
  const state = await evaluate(`(() => ({
    canvas: document.querySelectorAll('.leaflet-overlay-pane canvas').length,
    noData: Boolean(document.querySelector('.notice[role="alert"]')),
    banner: document.querySelector('.provenance-banner, .banner')?.textContent ?? '',
  }))()`)
  return state.canvas > 0 ? state : null
})
check(
  'A3. Los datos locales se cargan y se dibujan en el mapa',
  dataLoaded.canvas > 0 && dataLoaded.noData === false,
  `canvas=${dataLoaded.canvas}`,
)

const emptyState = await waitFor('estado vacío de la lista', async () => {
  await click('#tab-reports', { required: false })
  await sleep(120)
  return text('.report-state-box')
})
check(
  'A4. Estado vacío inicial visible en la lista de reportes',
  typeof emptyState === 'string' && emptyState.includes('No hay reportes guardados'),
  emptyState?.slice(0, 60),
)

const swState = await waitFor('service worker activo', async () =>
  evaluate(
    `(async () => {
      const reg = await navigator.serviceWorker.getRegistration();
      const keys = await caches.keys();
      return {
        registered: Boolean(reg),
        active: Boolean(reg?.active),
        controller: Boolean(navigator.serviceWorker.controller),
        caches: keys,
      };
    })()`,
    { awaitPromise: true },
  ),
)
check(
  'A5. Service Worker registrado y activo',
  swState.registered && swState.active,
  JSON.stringify({ active: swState.active, controller: swState.controller, caches: swState.caches }),
)

const precache = await waitFor('precache poblado por Workbox', async () => {
  const state = await evaluate(
    `(async () => {
      const names = (await caches.keys()).filter((n) => n.includes('precache'));
      const urls = [];
      for (const name of names) {
        const cache = await caches.open(name);
        const keys = await cache.keys();
        for (const key of keys) urls.push(key.url);
      }
      return { names, urls };
    })()`,
    { awaitPromise: true },
  )
  return state.urls.length >= 8 ? state : null
})
const hasShellAsset = (pattern) => precache.urls.some((u) => pattern.test(u))
const shellComplete =
  hasShellAsset(/\/index\.html/) &&
  hasShellAsset(/\/assets\/index-[^/]+\.js/) &&
  hasShellAsset(/\/assets\/index-[^/]+\.css/) &&
  hasShellAsset(/\/data\/territorial\/barrios-veredas\.json/) &&
  hasShellAsset(/\/manifest\.webmanifest/)
check(
  'A6. El shell y los datos permitidos están precacheados por Workbox',
  shellComplete && precache.urls.length >= 8,
  `${precache.urls.length} URL únicas en ${precache.names.join(', ')}`,
)
info(`precache: ${precache.urls.map((u) => u.replace(/^https?:\/\/[^/]+\//, '')).join(' · ')}`)

// Recarga para que el service worker controle la página.
await reload()
const controlled = await evaluate('Boolean(navigator.serviceWorker.controller)', {
  awaitPromise: false,
})
check('A7. Tras recargar, la página está controlada por el Service Worker', controlled)

await click('.legend-toggle')
await sleep(250)
const legend = await evaluate(`(() => {
  const panel = document.querySelector('#panel-layers');
  if (!panel) return { ok: false };
  const labels = Array.from(panel.querySelectorAll('.legend-label')).map((n) => n.textContent.trim());
  return {
    ok: true,
    open: document.querySelector('.legend-shell')?.classList.contains('is-open') ?? false,
    labels,
    checkboxes: panel.querySelectorAll('input[type="checkbox"]').length,
    counts: Array.from(panel.querySelectorAll('.legend-count')).slice(0, 6).map((n) => n.textContent.trim()),
  };
})()`)
check(
  'A8. La leyenda abre y lista capas con conteos',
  legend.ok && legend.open && legend.labels.length >= 8 && legend.checkboxes >= 8,
  `${legend.labels.length} filas, ${legend.checkboxes} controles`,
)
check(
  'A9. La leyenda ya no muestra las dos filas AOI retiradas',
  !legend.labels.some((l) => l.includes('Área piloto provisional')) &&
    !legend.labels.some((l) => l.includes('Área de estudio técnica')),
  legend.labels.filter((l) => /pilot|AOI|estudio técnica/i.test(l)).join(' | ') || 'sin filas AOI',
)
info(`filas: ${legend.labels.slice(0, 10).join(' · ')}`)

const toggle = await evaluate(`(() => {
  const panel = document.querySelector('#panel-layers');
  const boxes = Array.from(panel.querySelectorAll('input[type="checkbox"]'));
  const target = boxes.find((b) => !b.disabled);
  if (!target) return { ok: false };
  const before = target.checked;
  target.click();
  return { ok: true, before, after: target.checked };
})()`)
await sleep(400)
check(
  'A10. Las capas se pueden activar y desactivar sin errores',
  toggle.ok && toggle.before !== toggle.after,
  JSON.stringify(toggle),
)

await screenshot('01-escritorio.png')

/* --------------------------- A11. Crear reporte --------------------------- */

await click('#tab-reports', { required: false })
await click('.fab-create-report')
await waitFor('instrucción de selección', async () =>
  evaluate("Boolean(document.querySelector('.map-instruction'))"),
)
const selectingClasses = await evaluate(`(() => {
  const el = document.querySelector('.map');
  return el ? Array.from(el.classList) : null;
})()`)
check(
  'A11a. En modo selección el contenedor conserva las clases de Leaflet',
  Array.isArray(selectingClasses) && selectingClasses.includes('leaflet-container'),
  (selectingClasses ?? []).join(' '),
)
const box = await evaluate(`(() => {
  const el = document.querySelector('.leaflet-container').getBoundingClientRect();
  return { x: Math.round(el.x + el.width / 2), y: Math.round(el.y + el.height / 2) };
})()`)
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y, button: 'none', clickCount: 0 })
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 })
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 })
const formAppeared = await waitFor('formulario de reporte', async () =>
  evaluate("Boolean(document.querySelector('.report-form-card'))"),
)
check('A11. Un clic en el mapa abre el formulario de reporte', formAppeared)

const coords = await text('.report-form-coords-value')
check(
  'A12. El formulario muestra la coordenada elegida',
  typeof coords === 'string' && /6[.,]\d{3,4},\s*-75[.,]\d{3,4}/.test(coords),
  coords,
)

// Validación: guardar sin categoría debe mostrar error y no guardar.
await click('.report-form button[type="submit"]')
await sleep(200)
const validation = await text('#report-form-validation')
check(
  'A13. El formulario bloquea el guardado sin categoría y explica el motivo',
  typeof validation === 'string' && validation.includes('Selecciona una categoría'),
  validation,
)

await evaluate(`(() => {
  const radio = document.querySelector('input[name="category"][value="ANIMAL_ON_PATH"]');
  radio.click();
  return true;
})()`)
await sleep(150)
const animalFields = await evaluate(
  "Boolean(document.querySelector('#animal-context')) && Boolean(document.querySelector('#animal-kind'))",
)
check('A14. La categoría "Animal en la vía" despliega sus campos', animalFields)

await evaluate(`(() => {
  const select = document.querySelector('#animal-context');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
  setter.call(select, 'TEMPORARY_CROSSING');
  select.dispatchEvent(new Event('change', { bubbles: true }));
  const kind = document.querySelector('#animal-kind');
  const setInput = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setInput.call(kind, 'prueba-sintetica');
  kind.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
})()`)

const TEST_DESCRIPTION = 'PRUEBA F9 — reporte sintético de validación en navegador'
await setTextarea('#report-description', TEST_DESCRIPTION)
const photoResult = await attachSyntheticPhoto()
const previewOk = await waitFor('vista previa de fotografía', async () =>
  evaluate("Boolean(document.querySelector('.report-photo-preview img'))"),
)
check(
  'A15. La fotografía se procesa y muestra vista previa local',
  photoResult === 'ok' && previewOk,
  `attach=${photoResult}`,
)

await click('.report-form button[type="submit"]')
const savedToast = await waitFor('confirmación de guardado', async () =>
  evaluate(`(() => {
    const toast = document.querySelector('.map-toast-success');
    return toast ? toast.textContent.trim() : null;
  })()`),
)
check('A16. El reporte se guarda y la app lo confirma', Boolean(savedToast), savedToast?.slice(0, 70))

const cardState = await waitFor('tarjeta del reporte', async () => {
  const state = await evaluate(`(() => {
    const cards = Array.from(document.querySelectorAll('.report-card'));
    const card = cards.find((c) => (c.textContent || '').includes('PRUEBA F9'));
    if (!card) return null;
    return {
      count: cards.length,
      description: card.querySelector('.report-card-desc')?.textContent.trim() ?? '',
      tags: Array.from(card.querySelectorAll('.report-tag')).map((t) => t.textContent.trim()),
      hasPhoto: Boolean(card.querySelector('.report-photo-thumb')),
      markers: document.querySelectorAll('.baquiano-report-marker').length,
    };
  })()`)
  return state
})
check(
  'A17. La tarjeta aparece con descripción, etiquetas y miniatura',
  cardState.description.includes('PRUEBA F9') && cardState.hasPhoto,
  JSON.stringify({ tags: cardState.tags, hasPhoto: cardState.hasPhoto }),
)
check(
  'A18. La etiqueta de sincronización refleja el estado pendiente real',
  cardState.tags.includes('Pendiente de sincronización'),
  cardState.tags.join(' | '),
)
check(
  'A19. El marcador del reporte se dibuja en el mapa',
  cardState.markers >= 1,
  `marcadores=${cardState.markers}`,
)

const idbAfterCreate = await idbState()
check(
  'A20. IndexedDB v2 guarda reporte y fotografía en stores separados',
  idbAfterCreate.version === 2 &&
    idbAfterCreate.stores.includes('community_reports') &&
    idbAfterCreate.stores.includes('report_media') &&
    idbAfterCreate.reports.length === 1 &&
    idbAfterCreate.media.length === 1 &&
    idbAfterCreate.media[0].mimeType === 'image/jpeg',
  JSON.stringify({
    version: idbAfterCreate.version,
    reports: idbAfterCreate.reports.length,
    media: idbAfterCreate.media.map((m) => `${m.mimeType} ${m.width}x${m.height} ${m.size}B`),
  }),
)

const photoDims = idbAfterCreate.media[0]
check(
  'A21. La fotografía se re-encoda (JPEG, ≤1600 px, ≤300 KB)',
  Boolean(photoDims) && photoDims.width <= 1600 && photoDims.height <= 1600 && photoDims.size <= 300 * 1024,
  photoDims ? `${photoDims.width}x${photoDims.height} ${photoDims.size}B` : 'sin media',
)

await screenshot('02-reporte-creado.png')

/* ------------------- A22. Persistencia tras recargar ---------------------- */

await reload()
const afterReload = await waitFor('reporte persistido tras recargar', async () => {
  await click('#tab-reports', { required: false })
  await sleep(120)
  const state = await evaluate(`(() => {
    const cards = Array.from(document.querySelectorAll('.report-card'));
    const card = cards.find((c) => (c.textContent || '').includes('PRUEBA F9'));
    return card
      ? { count: cards.length, hasPhoto: Boolean(card.querySelector('.report-photo-thumb')), markers: document.querySelectorAll('.baquiano-report-marker').length }
      : null;
  })()`)
  return state
})
check(
  'A22. El reporte y su fotografía persisten tras recargar la página',
  afterReload.count === 1 && afterReload.hasPhoto && afterReload.markers >= 1,
  JSON.stringify(afterReload),
)

await clickText('.report-card button', 'Centrar en mapa')
await sleep(300)
const selected = await evaluate(
  "document.querySelectorAll('.report-card.is-selected').length",
)
check('A23. La consulta de un reporte lo selecciona y centra el mapa', selected === 1, `seleccionados=${selected}`)

await screenshot('03-consulta-reporte.png')

/* ---------------------- A24. Eliminación con medios ---------------------- */

await click('.report-card button.btn-ghost-danger')
await waitFor('confirmación de borrado', async () =>
  evaluate("Boolean(document.querySelector('.report-confirm-box'))"),
)
await click('.report-confirm-box button.btn-danger')
const afterDelete = await waitFor('borrado efectivo', async () => {
  const state = await evaluate(`(() => ({
    cards: document.querySelectorAll('.report-card').length,
    empty: document.querySelector('.report-state-box')?.textContent.trim() ?? '',
  }))()`)
  return state.cards === 0 ? state : null
})
const idbAfterDelete = await idbState()
check(
  'A24. La eliminación borra el reporte y su fotografía de IndexedDB',
  afterDelete.cards === 0 && idbAfterDelete.reports.length === 0 && idbAfterDelete.media.length === 0,
  JSON.stringify({ reports: idbAfterDelete.reports.length, media: idbAfterDelete.media.length }),
)
check(
  'A25. Tras eliminar, la lista vuelve al estado vacío',
  afterDelete.empty.includes('No hay reportes guardados'),
  afterDelete.empty.slice(0, 60),
)

/* --------------------------- A26. Panel de IA --------------------------- */

await click('.btn-ai-trigger')
const aiPanel = await waitFor('panel de IA', async () =>
  evaluate(`(() => {
    const panel = document.querySelector('#ai-assistant-panel');
    if (!panel) return null;
    return {
      open: panel.getAttribute('aria-hidden') !== 'true',
      text: panel.textContent.replace(/\\s+/g, ' ').trim().slice(0, 400),
      consent: (() => {
        const box = panel.querySelector('input[type="checkbox"]');
        return box ? box.checked : null;
      })(),
    };
  })()`),
)
check('A26. El panel del asistente territorial abre', aiPanel.open)
const aiStatus = await waitFor('estado del proveedor de IA', async () => {
  const value = await text('#ai-assistant-panel .ai-status')
  return value && !/Comprobando/i.test(value) ? value : null
})
check(
  'A27. Sin proveedor configurado, el asistente informa que la IA no está configurada',
  /no configurada|no disponible/i.test(aiStatus),
  aiStatus,
)
check(
  'A28. El consentimiento de contexto comunitario está desactivado por defecto',
  aiPanel.consent === false || aiPanel.consent === null,
  `checkbox=${aiPanel.consent}`,
)

await evaluate(`(() => {
  const el = document.querySelector('#ai-question');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
  setter.call(el, '¿Qué fuentes respaldan la educación rural?');
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
})()`)
await click('#ai-assistant-panel .ai-actions .btn-primary')
const aiReply = await waitFor('respuesta del asistente', async () => {
  const state = await evaluate(`(() => {
    const panel = document.querySelector('#ai-assistant-panel');
    const alert = panel.querySelector('.form-error[role="alert"]');
    const messages = panel.querySelectorAll('.ai-message-assistant, [data-role="assistant"]').length;
    return { alert: alert ? alert.textContent.trim() : null, messages };
  })()`)
  return state.alert ? state : null
})
check(
  'A29. Sin proveedor real la consulta devuelve un error neutral, no una respuesta simulada',
  /No se pudo obtener una respuesta/i.test(aiReply.alert) && aiReply.messages === 0,
  `${aiReply.alert?.slice(0, 80)} · respuestas=${aiReply.messages}`,
)
await screenshot('04-asistente-ia.png')
await clickText('#ai-assistant-panel button', 'Cerrar').catch(() => {})
await sleep(200)

console.log(`\nErrores de consola hasta ahora: ${consoleErrors.length}`)

/* ==================== B. PWA OFFLINE Y SINCRONIZACIÓN ==================== */

const observations = []
function observe(name, detail) {
  observations.push({ name, detail })
  console.log(`OBS  ${name} — ${detail}`)
}

const rowsBeforeOffline = await backendRows()
await setOffline(true)
await sleep(300)
const offlineFlag = await evaluate('navigator.onLine')
check('B1. Chrome simula pérdida de conexión y la app lo detecta', offlineFlag === false, `onLine=${offlineFlag}`)

await reload()
const offlineRender = await waitFor('render offline desde caché', async () => {
  const state = await evaluate(`(() => ({
    brand: document.querySelector('.brand h1')?.textContent ?? '',
    map: document.querySelectorAll('.leaflet-container').length,
    legendBtn: Boolean(document.querySelector('.legend-toggle')),
    status: document.querySelector('.header-status')?.textContent ?? '',
  }))()`)
  return state.brand === 'BAQUIANO' ? state : null
})
check(
  'B2. Recarga sin conexión servida por el Service Worker',
  offlineRender.map === 1 && offlineRender.legendBtn,
  `mapa=${offlineRender.map}`,
)
check(
  'B3. La interfaz informa el estado sin conexión',
  /Sin conexión|Offline|offline/i.test(offlineRender.status),
  offlineRender.status.replace(/\s+/g, ' ').trim().slice(0, 90),
)

const offlineData = await evaluate(`(() => ({
  legendCounts: Array.from(document.querySelectorAll('.legend-count')).slice(0, 5).map((n) => n.textContent.trim()),
  noData: Boolean(document.querySelector('.notice[role="alert"]')),
}))()`)
check(
  'B4. Los datos territoriales cacheados siguen disponibles offline',
  offlineData.legendCounts.some((c) => /\d/.test(c)) && offlineData.noData === false,
  JSON.stringify(offlineData.legendCounts),
)

// Reporte sintético creado sin conexión.
await click('#tab-reports', { required: false })
await click('.fab-create-report')
await waitFor('instrucción de selección offline', async () =>
  evaluate("Boolean(document.querySelector('.map-instruction'))"),
)
const offlineBox = await evaluate(`(() => {
  const el = document.querySelector('.leaflet-container').getBoundingClientRect();
  return { x: Math.round(el.x + el.width / 2), y: Math.round(el.y + el.height / 2) };
})()`)
await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: offlineBox.x, y: offlineBox.y, button: 'none', clickCount: 0 })
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: offlineBox.x, y: offlineBox.y, button: 'left', clickCount: 1 })
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: offlineBox.x, y: offlineBox.y, button: 'left', clickCount: 1 })
await waitFor('formulario offline abierto', async () =>
  evaluate("Boolean(document.querySelector('.report-form-card'))"),
)
await evaluate(`(() => {
  document.querySelector('input[name="category"][value="FLOODING"]').click();
  return true;
})()`)
const OFFLINE_DESCRIPTION = 'PRUEBA F9 — reporte sintético creado sin conexión'
await setTextarea('#report-description', OFFLINE_DESCRIPTION)
await click('.report-form button[type="submit"]')
const offlineSaved = await waitFor('reporte offline guardado', async () =>
  evaluate(`(() => {
    const card = Array.from(document.querySelectorAll('.report-card'))
      .find((c) => (c.textContent || '').includes('sin conexión'));
    if (!card) return null;
    return {
      tags: Array.from(card.querySelectorAll('.report-tag')).map((t) => t.textContent.trim()),
    };
  })()`),
)
check(
  'B5. Sin conexión se puede crear un reporte y queda pendiente',
  offlineSaved.tags.includes('Pendiente de sincronización'),
  offlineSaved.tags.join(' | '),
)

const idbOffline = await idbState()
const offlineRecord = idbOffline.reports.find((r) => r.description === OFFLINE_DESCRIPTION)
const offlineReportId = offlineRecord?.id
check(
  'B6. El reporte offline queda en IndexedDB como PENDING_LOCAL y UNVERIFIED',
  Boolean(offlineRecord) &&
    offlineRecord.syncStatus === 'PENDING_LOCAL' &&
    offlineRecord.verificationStatus === 'UNVERIFIED',
  JSON.stringify(idbOffline.reports.map((r) => `${r.type}/${r.syncStatus}/${r.verificationStatus}`)),
)

const rowsWhileOffline = await backendRows()
check(
  'B7. Sin conexión no se transmite nada al servidor',
  rowsWhileOffline.length === rowsBeforeOffline.length &&
    !rowsWhileOffline.some((r) => r.id === offlineReportId),
  `filas en backend=${rowsWhileOffline.length} (antes de desconectar ${rowsBeforeOffline.length})`,
)

// Intento de sincronización manual sin conexión: debe informar y conservar datos.
await click('.sync-bar-btn')
const offlineSyncMsg = await waitFor('mensaje de sincronización offline', async () => {
  const value = await text('.sync-bar-text')
  return value && /Sin conexión/.test(value) ? value : null
})
const idbAfterOfflineSync = await idbState()
check(
  'B8. El intento de sincronizar sin conexión avisa y conserva los datos',
  /Sin conexión/.test(offlineSyncMsg) &&
    idbAfterOfflineSync.reports.some(
      (r) => r.id === offlineReportId && r.syncStatus === 'PENDING_LOCAL',
    ),
  offlineSyncMsg.replace(/\s+/g, ' ').slice(0, 90),
)

await screenshot('05-offline.png')

// Recuperación de conexión: sincronización automática.
await setOffline(false)
const syncedState = await waitFor(
  'sincronización automática al recuperar conexión',
  async () => {
    const state = await idbState()
    const record = state.reports.find((r) => r.id === offlineReportId)
    return record && record.syncStatus === 'SYNCED' ? state : null
  },
  { timeout: 30000 },
)
const localRecord = syncedState.reports.find((r) => r.id === offlineReportId)
const rowsAfterSync = await backendRows()
const syncedMatches = rowsAfterSync.filter((r) => r.id === offlineReportId)
check(
  'B9. Al recuperar conexión el pendiente se sincroniza y pasa a SYNCED',
  localRecord?.syncStatus === 'SYNCED' && syncedMatches.length === 1,
  `local=${localRecord?.syncStatus} coincidencias remotas=${syncedMatches.length}`,
)
const uniqueIds = new Set(rowsAfterSync.map((r) => r.id)).size
check(
  'B10. La sincronización no duplica ni pierde información',
  uniqueIds === rowsAfterSync.length &&
    syncedMatches.length === 1 &&
    syncedMatches[0].verificationStatus === 'UNVERIFIED' &&
    syncedMatches[0].syncStatus === 'SYNCED',
  `filas=${rowsAfterSync.length} únicos=${uniqueIds} estado=${syncedMatches[0]?.syncStatus}/${syncedMatches[0]?.verificationStatus}`,
)

const cardAfterSync = await waitFor('etiqueta sincronizada en la lista', async () => {
  const state = await evaluate(`(() => {
    const card = Array.from(document.querySelectorAll('.report-card'))
      .find((c) => (c.textContent || '').includes('sin conexión'));
    return card ? Array.from(card.querySelectorAll('.report-tag')).map((t) => t.textContent.trim()) : null;
  })()`)
  return state && state.includes('Sincronizado con el servidor') ? state : null
})
check(
  'B11. La interfaz muestra el estado sincronizado tras confirmar el servidor',
  cardAfterSync.includes('Sincronizado con el servidor'),
  cardAfterSync.join(' | '),
)

const restored = syncedState.reports.find((r) =>
  (r.description ?? '').includes('PRUEBA F9 — reporte sintético de validación'),
)
check(
  'B12. El reporte eliminado solo en el dispositivo vuelve tras sincronizar (no hay borrado remoto)',
  Boolean(restored),
  restored ? `restaurado ${restored.id} (${restored.syncStatus})` : 'no restaurado',
)


await click('.sync-bar-btn')
const repeatMsg = await waitFor('resultado de sincronización repetida', async () => {
  const value = await text('.sync-bar-text')
  return value && /No hay reportes pendientes/.test(value) ? value : null
})
const rowsAfterRepeat = await backendRows()
check(
  'B13. Repetir la sincronización no genera duplicados',
  rowsAfterRepeat.filter((r) => r.id === offlineReportId).length === 1 &&
    new Set(rowsAfterRepeat.map((r) => r.id)).size === rowsAfterRepeat.length &&
    /No hay reportes pendientes/.test(repeatMsg),
  `filas=${rowsAfterRepeat.length} con el UUID=${rowsAfterRepeat.filter((r) => r.id === offlineReportId).length}`,
)


observe(
  'Autorización antes de transmitir pendientes',
  'No existe confirmación por reporte: con backend configurado y conexión, los pendientes se envían automáticamente al iniciar y al recuperar conexión. El único consentimiento explícito implementado es el de contexto comunitario del asistente de IA.',
)

/* ======================== C. DISEÑO MÓVIL Y CIERRE ======================== */

await setViewport(390, 844, true)
await reload()
const mobile = await waitFor('vista móvil', async () => {
  const state = await evaluate(`(() => {
    const rect = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height) };
    };
    return {
      width: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      map: rect('.leaflet-container'),
      legendToggle: rect('.legend-toggle'),
      fab: rect('.fab-create-report'),
      brand: document.querySelector('.brand h1')?.textContent ?? '',
    };
  })()`)
  return state.brand === 'BAQUIANO' ? state : null
})
check(
  'C1. La app se adapta a 390×844 sin desbordamiento horizontal',
  mobile.scrollWidth <= mobile.width + 1,
  `scrollWidth=${mobile.scrollWidth} innerWidth=${mobile.width}`,
)
check(
  'C2. En móvil hay mapa, botón de leyenda y botón de crear reporte visibles',
  mobile.map && mobile.map.w >= 300 && mobile.legendToggle && mobile.legendToggle.w > 0 &&
    mobile.fab && mobile.fab.w > 0,
  JSON.stringify({ map: mobile.map, legend: mobile.legendToggle, fab: mobile.fab }),
)

await click('.legend-toggle')
await sleep(300)
const mobileLegend = await evaluate(`(() => {
  const shell = document.querySelector('.legend-shell');
  const r = shell.getBoundingClientRect();
  return {
    open: shell.classList.contains('is-open'),
    width: Math.round(r.width),
    innerWidth: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    reports: document.querySelectorAll('.report-card').length,
  };
})()`)
check(
  'C3. La leyenda móvil abre a pantalla completa sin desbordar',
  mobileLegend.open && mobileLegend.scrollWidth <= mobileLegend.innerWidth + 1,
  JSON.stringify(mobileLegend),
)
check(
  'C4. Los reportes guardados siguen visibles en móvil',
  mobileLegend.reports >= 1,
  `tarjetas=${mobileLegend.reports}`,
)
await screenshot('06-movil-leyenda.png')

await setViewport(1440, 900, false)
await reload()
await screenshot('07-escritorio-final.png')

/* ------------------------------ Resumen ------------------------------ */

const uncaught = consoleErrors.filter((e) => e.startsWith('exception:'))
check('D1. Sin excepciones no controladas durante todo el recorrido', uncaught.length === 0, uncaught.slice(0, 3).join(' | ') || 'ninguna')
if (consoleErrors.length > 0) {
  info(`errores de consola registrados: ${consoleErrors.length}`)
  for (const entry of consoleErrors.slice(0, 5)) info(`  ${entry.slice(0, 160)}`)
}

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} comprobaciones OK`)
if (failed.length > 0) {
  console.log('Fallos:')
  for (const f of failed) console.log(`  - ${f.name} :: ${f.detail}`)
}
console.log(`Capturas: ${SHOT_DIR}`)
await browser.send('Target.closeTarget', { targetId })
browser.ws.close()
process.exit(failed.length > 0 ? 1 : 0)
