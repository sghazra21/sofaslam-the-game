import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { getCertificate } from '../server/certificate.ts';
import { serveFiles } from '../server/files.ts';
import { createRelay } from '../server/relay.ts';
import { SwingDetector } from '../src/shared/swing.ts';

/** A bell-shaped swing sampled at `hz`, starting at `start` milliseconds. */
function feed(d: SwingDetector, peak: number, hz: number, start = 0) {
  const swings = [];
  for (let t = 0; t <= 400; t += 1000 / hz) {
    const swing = d.push(20 + peak * Math.exp(-(((t - 200) / 70) ** 2)), start + t);
    if (swing) swings.push({ ...swing, at: start + t });
  }
  return swings;
}

test('one swing is found once, at its fastest moment, at any sample rate', () => {
  for (const hz of [50, 60, 100]) {
    const swings = feed(new SwingDetector(), 800, hz);
    assert.equal(swings.length, 1);
    assert.ok(Math.abs(swings[0]!.at - swings[0]!.age - 200) <= 1000 / hz);
    assert.ok(swings[0]!.age < 80);
  }
});

test('harder swings are stronger, waving is ignored, and swings can repeat', () => {
  const power = (peak: number) => feed(new SwingDetector(), peak, 60)[0]?.power ?? -1;
  assert.equal(power(200), -1);
  assert.ok(power(450) > 0 && power(450) < power(800));
  assert.equal(power(2000), 1);
  const d = new SwingDetector();
  assert.equal(feed(d, 800, 60, 0).length + feed(d, 800, 60, 500).length, 2);
  assert.ok(d.activity() > 0.5);
  assert.equal(d.activity(), 0);
});

type Client = { ws: WebSocket; next: (type: string) => Promise<any>; closed: Promise<number> };

function connect(url: string, options = {}): Client {
  const ws = new WebSocket(url, options);
  const inbox: any[] = [];
  const waiting: (() => void)[] = [];
  ws.on('message', (data) => {
    inbox.push(JSON.parse(String(data)));
    waiting.splice(0).forEach((wake) => wake());
  });
  ws.on('error', () => {});
  const closed = new Promise<number>((done) => ws.on('close', done));
  const next = async (type: string): Promise<any> => {
    for (;;) {
      const i = inbox.findIndex((m) => m.type === type);
      if (i >= 0) return inbox.splice(i, 1)[0];
      await new Promise<void>((wake) => waiting.push(wake));
    }
  };
  return { ws, next, closed };
}

async function withRelay(run: (base: string) => Promise<void>, options = {}) {
  const relay = createRelay('https://phone.test', options);
  const server = createServer();
  relay.attach(server);
  await once(server.listen(0, '127.0.0.1'), 'listening');
  try {
    await run(`ws://127.0.0.1:${(server.address() as AddressInfo).port}/ws`);
  } finally {
    relay.close();
    server.close();
  }
}

const limit = { timeout: 5000 };

test('phones reach their own game, and the game reaches its phones', limit, () => withRelay(async (base) => {
  const host = connect(`${base}?role=host`);
  const room = await host.next('room');
  assert.equal(room.phoneBase, 'https://phone.test');
  await host.next('phone');
  await host.next('phone');
  // Phone links read `#1-token`, so a token must never contain a dash.
  for (const token of room.tokens) assert.match(token, /^[0-9a-f]{32}$/);
  const phone = connect(`${base}?token=${room.tokens[1]}`);
  assert.deepEqual(await host.next('phone'), { type: 'phone', slot: 1, connected: true });
  phone.ws.send('not json');
  phone.ws.send(JSON.stringify({ type: 'swing', power: 9, age: 0, shot: 'drive', aim: null }));
  phone.ws.send(JSON.stringify({ type: 'swing', power: 0.4, age: 0, shot: 'dropkick', aim: 0 }));
  phone.ws.send(JSON.stringify({ type: 'swing', power: 0.5, age: 30, shot: 'slice', aim: -0.5 }));
  const swing = await host.next('swing');
  assert.equal(swing.slot, 1);
  assert.equal(swing.power, 0.5);
  assert.equal(swing.shot, 'slice');
  assert.equal(swing.aim, -0.5);
  phone.ws.send(JSON.stringify({ type: 'tilt', q: [0, 0, 9, 1] }));
  phone.ws.send(JSON.stringify({ type: 'tilt', q: [0, 0, 0, 1] }));
  assert.deepEqual((await host.next('tilt')).q, [0, 0, 0, 1]);
  assert.ok(swing.age >= 30 && swing.age < 200);
  host.ws.send(JSON.stringify({ type: 'cue', slot: 1, in: 0.8 }));
  assert.equal((await phone.next('cue')).in, 0.8);
  phone.ws.send(JSON.stringify({ type: 'press', screen: 'nonsense' }));
  phone.ws.send(JSON.stringify({ type: 'press', screen: 'paused' }));
  assert.deepEqual(await host.next('press'), { type: 'press', slot: 1, screen: 'paused', alt: false });
  host.ws.send(JSON.stringify({ type: 'screen', slot: 1, screen: 'over' }));
  assert.equal((await phone.next('screen')).screen, 'over');
  const newer = connect(`${base}?token=${room.tokens[1]}`);
  assert.equal(await phone.closed, 4001);
  await host.next('phone');
  newer.ws.close();
  assert.equal((await host.next('phone')).connected, false);
}));

test('a reloaded PC page keeps its phones; a closed one lets them go', limit, () => withRelay(async (base) => {
  const host = connect(`${base}?role=host`);
  const room = await host.next('room');
  const phone = connect(`${base}?token=${room.tokens[0]}`);
  await once(phone.ws, 'open');
  host.ws.close();
  await host.closed;
  const back = connect(`${base}?role=host&resume=${room.resume}`);
  assert.deepEqual((await back.next('room')).tokens, room.tokens);
  assert.equal((await back.next('phone')).connected, true);
  back.ws.close();
  assert.equal(await phone.closed, 4002);
}, { keepRoom: 150 }));

test('strangers are refused and floods are dropped', limit, () => withRelay(async (base) => {
  const status = (url: string, options = {}) => new Promise((done) => {
    new WebSocket(url, options).on('unexpected-response', (_, res) => done(res.statusCode)).on('error', () => {});
  });
  assert.equal(await status(`${base}?token=wrong`), 401);
  assert.equal(await status(`${base}?role=host`, { origin: 'https://evil.test' }), 403);
  const host = connect(`${base}?role=host`);
  const room = await host.next('room');
  let received = 0;
  host.ws.on('message', (data) => { if (String(data).includes('active')) received++; });
  const phone = connect(`${base}?token=${room.tokens[0]}`);
  await once(phone.ws, 'open');
  for (let i = 0; i < 500; i++) phone.ws.send('{"type":"active","level":0.5}');
  await new Promise((done) => setTimeout(done, 200));
  assert.ok(received >= 40 && received <= 80, `${received} got through`);
}));

test('only built files are served', limit, async () => {
  const folder = mkdtempSync(join(tmpdir(), 'sofa-slam-'));
  writeFileSync(join(folder, 'index.html'), 'home');
  writeFileSync(join(folder, 'phone.html'), 'phone');
  const server = createServer(serveFiles(folder));
  await once(server.listen(0, '127.0.0.1'), 'listening');
  const { port } = server.address() as AddressInfo;
  const get = (path: string) => new Promise((done) => {
    request({ port, host: '127.0.0.1', path }, (res) => { res.resume(); done(res.statusCode); }).end();
  });
  try {
    assert.equal(await get('/'), 200);
    assert.equal(await get('/phone?x=1'), 200);
    for (const path of ['/../package.json', '/..%2f..%2fpackage.json', '/%5c..%5cpackage.json', '/%', '/none.js', '/%00.html']) {
      assert.ok([400, 404].includes(await get(path) as number), path);
    }
  } finally {
    server.close();
    rmSync(folder, { recursive: true });
  }
});

test('the certificate is reused until the address changes', () => {
  const folder = mkdtempSync(join(tmpdir(), 'sofa-slam-'));
  try {
    const first = getCertificate(folder, '192.168.1.5');
    assert.equal(getCertificate(folder, '192.168.1.5').cert, first.cert);
    assert.notEqual(getCertificate(folder, '192.168.1.6').cert, first.cert);
  } finally {
    rmSync(folder, { recursive: true });
  }
});
