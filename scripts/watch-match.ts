/**
 * Plays a whole match in a real browser with nobody at the PC: npm run watch-match -- <output folder> [solo|duo|learn] [seconds]
 * Fake phones press Play, Pause, Resume and Play again. Saves pictures and reports frame rate and page errors.
 * Needs the game running (npm run play) and Chrome installed; set CHROME if it lives elsewhere.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { WebSocket } from 'ws';

const out = process.argv[2] ?? 'watch';
const mode = process.argv[3] ?? 'solo';
const seconds = Number(process.argv[4] ?? 240);
const game = process.env.GAME ?? 'http://localhost:8080/';
const chrome = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
// Its own port each time, so two runs can go side by side.
const port = 9300 + (process.pid % 600);

mkdirSync(out, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'sofa-slam-'));
const browser = spawn(chrome, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--window-size=1440,810', '--no-first-run', '--mute-audio', game]);
const phones: ReturnType<typeof spawn>[] = [];

try {
  let page: { webSocketDebuggerUrl: string } | undefined;
  for (let i = 0; i < 40 && !page; i++) {
    await sleep(250);
    const list = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json(), () => []) as { type: string; url: string; webSocketDebuggerUrl: string }[];
    page = list.find((p) => p.type === 'page' && p.url.startsWith(game));
  }
  if (!page) throw new Error('Chrome did not open the game');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((done) => ws.once('open', done));
  let id = 0;
  const waiting = new Map<number, (result: any) => void>();
  ws.on('message', (data) => {
    const m = JSON.parse(String(data));
    if (m.id) waiting.get(m.id)?.(m.result);
    if (m.method === 'Runtime.exceptionThrown') console.log('PAGE ERROR', m.params.exceptionDetails.exception?.description);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') console.log('CONSOLE', m.params.args.map((a: any) => a.value ?? a.description).join(' '));
  });
  const call = (method: string, params = {}) => new Promise<any>((done) => {
    waiting.set(++id, done);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const run = async (expression: string) => (await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
  const picture = async (name: string) => writeFileSync(join(out, `${name}.jpg`), Buffer.from((await call('Page.captureScreenshot', { format: 'jpeg', quality: 80 })).data, 'base64'));

  await call('Runtime.enable');
  await sleep(2500);
  if (mode === 'duo') await run(`document.querySelector('[value=duo]').click()`);
  await sleep(500);
  await picture('menu');
  await run(`window.frames_ = 0; (function count() { frames_++; requestAnimationFrame(count); })()`);
  const links: string[] = await run(`[...document.querySelectorAll('.pair img')].map((i) => i.dataset.link)`);
  for (const link of mode === 'duo' ? links : links.slice(0, 1)) {
    phones.push(spawn(process.execPath, ['scripts/fake-phone.ts', link, String(seconds), mode], { stdio: 'inherit' }));
  }

  let before = '';
  let results = 0;
  for (let i = 0; i < seconds; i++) {
    const frames = await run('frames_');
    await sleep(1000);
    const now = await run(`document.querySelector('#paused').open ? 'paused' : document.querySelector('#results').open ? 'results' : !document.querySelector('#menu').hidden ? 'menu' : document.querySelector('#lesson').hidden ? 'play' : document.querySelector('#lesson h2').textContent`);
    if (now !== before) {
      console.log(i, now, 'frames per second', (await run('frames_')) - frames);
      await picture(`${String(i).padStart(3, '0')}-${now}`);
      if (now === 'results') results++;
    } else if (i % 12 === 0) await picture(`${String(i).padStart(3, '0')}-${now}`);
    if (results && now === 'play') break; // the phone started a rematch
    before = now;
  }
  console.log(results ? 'match finished and restarted from the phone' : 'NO RESULT in time');
  await call('Browser.close');
} finally {
  for (const phone of phones) phone.kill();
  browser.kill();
  await sleep(1000);
  // The async version retries while Chrome still lets go of its files; rmSync gave up at once.
  await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}
