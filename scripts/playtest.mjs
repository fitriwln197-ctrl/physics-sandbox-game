// Dev-only play-test (NOT shipped in game/): drives headless Chrome over CDP,
// plays the real game with dispatched mouse/keyboard input — click to start,
// pick the box tool, stack 5 boxes by hand — and reports whether the tower
// goal fires, with zero console errors. Usage: node scripts/playtest.mjs [port]
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const CHROME = '/opt/meta-chromium/chrome';
const PORT = Number(process.argv[2] ?? 8080);
const BASE = `http://127.0.0.1:${PORT}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const policyPath = join(tmpdir(), 'tumbleworks-playtest-policy.txt');
const policy = 'hatch-webgl-allowed-domains-v1\nexample.com\n';
writeFileSync(policyPath, policy);
const policySha = createHash('sha256').update(policy).digest('hex');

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
  '--remote-debugging-port=9223',
  `--user-data-dir=${join(tmpdir(), 'tumbleworks-playtest-profile')}`,
  `--hatch-webgl-allowed-domains-file=${policyPath}`,
  `--hatch-webgl-allowed-domains-sha256=${policySha}`,
  `${BASE}/index.html`,
], { stdio: 'ignore' });

async function browserEndpoint() {
  for (let i = 0; i < 100; i += 1) {
    try {
      const res = await fetch('http://127.0.0.1:9223/json/version');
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

let failed = false;
try {
  const cdp = new Cdp(await browserEndpoint());
  await cdp.open();
  let targetId = null;
  for (let i = 0; i < 50 && !targetId; i += 1) {
    try {
      const list = await (await fetch('http://127.0.0.1:9223/json/list')).json();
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
      errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      errors.push(message.params.args.map((a) => a.value ?? a.description).join(' '));
    }
  };

  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false }, sessionId);
  await sleep(800);

  const evalState = async (expr) => {
    const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error(`eval failed: ${expr}`);
    return r.result.value;
  };
  const click = async (x, y) => {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }, sessionId);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }, sessionId);
    await sleep(60);
  };

  console.log('state at load:', await evalState('window.__tumble.state'));
  // Click to start from the title screen.
  await click(640, 400);
  await sleep(300);
  console.log('state after click:', await evalState('window.__tumble.state'));
  // Pick the box tool (first toolbar button, centred at x=325, y=67).
  await click(325, 67);
  console.log('tool after toolbar click:', await evalState('window.__tumble.input.tool'));
  // Stack 5 boxes at x=280 on the left platform (top 560), centres 532..308.
  for (const y of [532, 476, 420, 364, 308]) {
    await click(280, y);
    await sleep(120);
  }
  await sleep(3000);
  const parts = await evalState('window.__tumble.world.bodies.length');
  const tower = await evalState('window.__tumble.goalsDone.tower');
  const level = await evalState('window.__tumble.towerLevel()');
  const score = await evalState('window.__tumble.score');
  console.log(`parts=${parts} towerLevel=${level} towerGoal=${tower} score=${score}`);
  // Restart with R, then place a ball and a plank.
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'r', code: 'KeyR', text: 'r' }, sessionId);
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'r', code: 'KeyR' }, sessionId);
  await sleep(400);
  console.log('parts after R restart:', await evalState('window.__tumble.world.bodies.length'));
  await click(443, 67); // ball tool (second button)
  await click(900, 300);
  await sleep(1500);
  console.log('parts after ball place:', await evalState('window.__tumble.world.bodies.length'));

  if (errors.length) {
    console.error('Browser errors:');
    for (const e of errors) console.error(`  ${e}`);
    failed = true;
  } else {
    console.log('No browser errors.');
  }
  if (!tower) {
    console.error('PLAY-TEST FAIL: tower goal did not fire after stacking 5 boxes by mouse');
    failed = true;
  }
  if (parts < 9) {
    console.error(`PLAY-TEST FAIL: expected 9 parts after stacking (4 target + 5 boxes), got ${parts}`);
    failed = true;
  }
  cdp.close();
} finally {
  chrome.kill('SIGKILL');
}
process.exit(failed ? 1 : 0);
