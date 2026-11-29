// Dev-only screenshot tool (NOT shipped in game/): drives headless Chrome over CDP
// with Node's built-in WebSocket, loads each ?shot= scene from shots.json, waits for
// window.__shotReady, and saves a JPEG screenshot.
// Usage: node scripts/shot.mjs [port]  (game must be served, e.g. node serve.ts)
//
// This Chromium build (Hatch/Muse) refuses to start without a WebGL domain policy;
// the game uses canvas 2D only, so a minimal valid contract for a registrable
// domain is enough. It also needs local-network overrides for 127.0.0.1.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const CHROME = '/opt/meta-chromium/chrome';
const PORT = Number(process.argv[2] ?? 8080);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = JSON.parse(readFileSync(new URL('../shots.json', import.meta.url), 'utf8'));
const ROOT = new URL('..', import.meta.url).pathname;
mkdirSync(join(ROOT, 'screenshots'), { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const policyPath = join(tmpdir(), 'tumbleworks-webgl-policy.txt');
const policy = 'hatch-webgl-allowed-domains-v1\nexample.com\n';
writeFileSync(policyPath, policy);
const policySha = createHash('sha256').update(policy).digest('hex');

const firstUrl = `${BASE}/index.html${SHOTS[0].query}`;

const chrome = spawn(CHROME, [
  '--headless=new',
  '--no-sandbox',
  '--disable-gpu',
  '--disable-dev-shm-usage',
  '--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWarn',
  `--ip-address-space-overrides=127.0.0.1:${PORT}=public`,
  '--hide-scrollbars',
  '--force-device-scale-factor=1',
  '--window-size=1280,720',
  '--remote-debugging-port=9222',
  `--user-data-dir=${join(tmpdir(), 'tumbleworks-chrome-profile')}`,
  `--hatch-webgl-allowed-domains-file=${policyPath}`,
  `--hatch-webgl-allowed-domains-sha256=${policySha}`,
  firstUrl,
], { stdio: 'ignore' });

async function browserEndpoint() {
  for (let i = 0; i < 100; i += 1) {
    try {
      const res = await fetch('http://127.0.0.1:9222/json/version');
      if (res.ok) return (await res.json()).webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await sleep(100);
  }
  throw new Error('Chrome did not open a debugging port');
}

class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.nextId = 1;
    this.pending = new Map();
    this.onEvent = null;
  }

  async open() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method && this.onEvent) {
        this.onEvent(msg);
      }
    });
  }

  send(method, params = {}, sessionId) {
    const id = this.nextId;
    this.nextId += 1;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    this.ws.send(JSON.stringify(payload));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  close() { this.ws.close(); }
}

try {
  const cdp = new Cdp(await browserEndpoint());
  await cdp.open();

  // Attach to the page Chrome opened itself: a browser-initiated local navigation,
  // which the browser's local-network checks allow.
  let targetId = null;
  for (let i = 0; i < 50 && !targetId; i += 1) {
    try {
      const list = await (await fetch('http://127.0.0.1:9222/json/list')).json();
      targetId = list.find((entry) => entry.type === 'page')?.id ?? null;
    } catch { /* not ready */ }
    if (!targetId) await sleep(100);
  }
  if (!targetId) throw new Error('Chrome opened no page target');
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });

  const errors = [];
  cdp.onEvent = (message) => {
    if (message.sessionId !== sessionId) return;
    if (message.method === 'Runtime.exceptionThrown') {
      const detail = message.params.exceptionDetails;
      errors.push(detail.exception?.description ?? detail.text);
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      errors.push(message.params.args.map((arg) => arg.value ?? arg.description).join(' '));
    }
  };

  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false }, sessionId);

  for (const shot of SHOTS) {
    const target = `${BASE}/index.html${shot.query.startsWith('?') ? shot.query : `?${shot.query}`}`;
    await cdp.send('Page.navigate', { url: target }, sessionId);
    let ready = false;
    for (let i = 0; i < 150; i += 1) {
      await sleep(100);
      try {
        const result = await cdp.send('Runtime.evaluate', { expression: 'window.__shotReady === true', returnByValue: true }, sessionId);
        if (result.result.value === true) { ready = true; break; }
      } catch { /* page still loading */ }
    }
    if (!ready) {
      console.error(`shot ${shot.name} never became ready`);
      for (const error of errors) console.error(`  ${error}`);
      const probe = await cdp.send('Runtime.evaluate', {
        expression: 'location.href + " | " + document.title + " | " + document.body.innerText.slice(0, 200)',
        returnByValue: true,
      }, sessionId);
      console.error(`  probe: ${probe.result.value}`);
      throw new Error(`shot ${shot.name} never became ready`);
    }
    await sleep(250);
    const capture = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 85, fromSurface: true, captureBeyondViewport: false }, sessionId);
    const bytes = Buffer.from(capture.data, 'base64');
    writeFileSync(join(ROOT, 'screenshots', shot.name), bytes);
    console.log(`${shot.name}  ${bytes.length} bytes  <- ${shot.query}`);
  }

  if (errors.length) {
    console.error('Browser errors:');
    for (const error of errors) console.error(`  ${error}`);
  } else {
    console.log('No browser errors.');
  }
  cdp.close();
} finally {
  chrome.kill('SIGKILL');
}
