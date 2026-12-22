# Phone Connection Test Implementation Plan

> **Superseded** by [2026-12-22-quick-play.md](2026-12-22-quick-play.md), which includes the phone connection. Kept for its reasoning.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prove that a real iPhone and a real Android phone can stream motion data to the PC at the same time, over local HTTPS.

**Architecture:** One Node process runs two servers. `http://localhost:8080` serves the PC page (QR codes and live readings) on this PC only. `https://<Wi-Fi address>:8443` serves the phone page and receives motion over WebSocket, then relays it to the PC page.

**Tech Stack:** Node 24 running TypeScript directly, `ws`, `qrcode`, `node-forge` (certificate), Node's built-in test runner. Plain HTML and JavaScript pages. Vite and Three.js join in the next plan, when there is a game to build.

**Spec:** `docs/superpowers/specs/2026-12-22-pairing-and-tennis-design.md` (build order, step 1)

## Global Constraints

- Two player slots. Each QR code holds the PC's Wi-Fi address and a random token valid until the game closes.
- Reject wrong tokens, malformed messages and oversized messages (over 512 bytes).
- Phones send at most 60 messages per second.
- Certificates and keys live in `certs/`, which is never committed.
- No internet service is involved.

## Review Focus

1. Wi-Fi address changed since the last run: a new certificate is made (Task 1).
2. Phone locks or drops Wi-Fi, then returns: it retakes its slot (Task 2).
3. Two phones scan the same QR code: the newest wins and the old one is told (Task 2).
4. Sensors report null, as on a device without a gyroscope: the phone says so and sends nothing (Task 3).
5. Another website open on the PC tries to read the localhost feed: refused by Origin check (Task 2).

---

### Task 1: Local address and certificate

**Files:**
- Create: `package.json` (`"type": "module"`; scripts `start`: `node server/main.ts`, `test`: `node --test`, `check`: `tsc --noEmit`), `tsconfig.json` (strict, `erasableSyntaxOnly`, `allowImportingTsExtensions`, `noEmit`)
- Create: `server/network.ts`, `server/certificate.ts`
- Modify: `.gitignore` (add `certs/`)
- Test: `server/certificate.test.ts`

**Interfaces:**
- Produces: `getLanAddress(): Promise<string>`; `loadCertificate(dir: string, ip: string): { key: string; cert: string }`

- [ ] **Step 1:** Install `ws qrcode node-forge`, and as dev dependencies `typescript @types/node @types/ws @types/node-forge`.
- [ ] **Step 2: Write failing tests**, each using a fresh temporary directory and `new X509Certificate(cert)` from `node:crypto`:

```ts
test('certificate covers the address', () => {
  assert.equal(new X509Certificate(loadCertificate(dir, '192.168.1.5').cert).checkIP('192.168.1.5'), '192.168.1.5');
});
test('same address reuses the certificate', () => {
  assert.equal(loadCertificate(dir, '192.168.1.5').cert, loadCertificate(dir, '192.168.1.5').cert);
});
test('changed address makes a new certificate', () => {
  loadCertificate(dir, '192.168.1.5');
  assert.equal(new X509Certificate(loadCertificate(dir, '192.168.1.9').cert).checkIP('192.168.1.9'), '192.168.1.9');
});
```

- [ ] **Step 3:** Run `npm test`. Expected: FAIL, module not found.
- [ ] **Step 4: Implement `loadCertificate`.** RSA 2048, SHA-256, self-signed, valid 365 days, random positive serial, common name `Sofa Slam local`. Extensions: IP subject alternative name, `serverAuth`, and `cA: true` so an iPhone can trust it if needed. Store as `key.pem` and `cert.pem`. Regenerate when missing, expired, or the address does not match.
- [ ] **Step 5: Implement `getLanAddress`.** Return `process.env.HOST_IP` if set. Otherwise connect a UDP socket to `8.8.8.8:53` (this sends no packet) and return its local address, which skips virtual adapters. On failure, throw an error telling the user to join Wi-Fi or set `HOST_IP`.
- [ ] **Step 6:** Run `npm test` and `npm run check`. Expected: PASS, no type errors.
- [ ] **Step 7:** Commit: `Add local address lookup and HTTPS certificate`.

### Task 2: Relay server

**Files:**
- Create: `server/motion.ts`, `server/relay.ts`
- Test: `server/motion.test.ts`, `server/relay.test.ts`

**Interfaces:**
- Consumes: `loadCertificate` from Task 1
- Produces:
  - `type Motion = { t: number; rot: [number, number, number]; acc: [number, number, number]; ori: [number, number, number] }`
  - `parseMotion(raw: string): Motion | null`
  - `startRelay(opts: { key: string; cert: string; phonePort: number; pcPort: number; publicDir: string; lanAddress: string }): Promise<{ tokens: [string, string]; phonePort: number; pcPort: number; close(): Promise<void> }>` (port 0 picks a free port; returned ports are the real ones)
  - Phone socket: `wss://<ip>:<phonePort>/ws?token=<token>`
  - PC socket: `ws://localhost:<pcPort>/ws`, which receives `{ type: 'motion', slot: 1 | 2, data: Motion }` and `{ type: 'status', slot: 1 | 2, connected: boolean, rtt: number | null }`
  - `GET http://localhost:<pcPort>/pairing` returns `[{ slot, url, qr }]`, where `url` is `https://<ip>:<phonePort>/#<token>` and `qr` is a data URL

- [ ] **Step 1: Write failing parser tests:** a valid message round-trips; `null` is returned for invalid JSON, a missing field, a two-number array, a string or `null` in an array, and input over 512 bytes.
- [ ] **Step 2: Write failing relay tests** using real sockets on port 0 (phone clients use `rejectUnauthorized: false`):
  - `wrong token is refused`: the connection fails with HTTP 401.
  - `motion reaches the PC with its slot`: a message sent with `tokens[1]` arrives with `slot: 2`.
  - `malformed message is dropped`: a bad message followed by a good one delivers only the good one.
  - `newest phone takes the slot`: the first socket closes with code 4001, the second still delivers.
  - `phone can rejoin`: close, reconnect with the same token, and motion arrives again.
  - `foreign origin is refused`: a PC socket with `Origin: https://example.com` fails with HTTP 403.
- [ ] **Step 3:** Run `npm test`. Expected: the new tests FAIL.
- [ ] **Step 4: Implement both files.** Tokens are `randomBytes(16).toString('hex')`. Set `maxPayload: 512`. The PC server listens on `localhost` only and accepts only the Origin `http://localhost:<pcPort>`. Ping each phone every second to measure round-trip time. A closing socket marks its slot disconnected only if it still owns that slot. Serve a fixed list of files: `/` maps to `pc.html` or `phone.html`, and `/pc.js`, `/phone.js`, `/sensors.js` map to themselves; anything else is 404. The phone server also serves `/cert`, the public certificate only, as `application/x-x509-ca-cert`.
- [ ] **Step 5:** Run `npm test` and `npm run check`. Expected: PASS.
- [ ] **Step 6:** Commit: `Add relay between phones and PC page`.

### Task 3: Phone page and PC page

**Files:**
- Create: `public/phone.html`, `public/phone.js`, `public/sensors.js`, `public/pc.html`, `public/pc.js`, `server/main.ts`
- Test: `public/sensors.test.js`

**Interfaces:**
- Consumes: everything Task 2 produces
- Produces: `toMotion(motionEvent, orientationEvent, now): Motion | null` in `public/sensors.js`

- [ ] **Step 1: Write failing tests:** `toMotion` maps `rotationRate` alpha, beta, gamma to `rot`, `acceleration` x, y, z to `acc`, and orientation alpha, beta, gamma to `ori`; it returns `null` if either event is missing or any reading is null.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL. Implement `toMotion`. Run again. Expected: PASS.
- [ ] **Step 3: Build the phone page.** One large **Start** button. Its tap calls `DeviceMotionEvent.requestPermission()` and `DeviceOrientationEvent.requestPermission()` together where they exist, then requests a screen wake lock where supported. Show one status at a time: `Connecting`, `Connected as Player N`, `Motion permission denied`, `No motion sensor found` (no valid reading within 2 seconds), `Replaced by another phone` (code 4001, no retry), `Connection lost, retrying` (retry every second). The server sends `{ slot }` on connect. Send at most once every 16 ms.
- [ ] **Step 4: Build the PC page.** For each slot: QR code, connected state, messages per second, round-trip time, live rotation speed (length of `rot`, degrees per second), and highest speed in the last 2 seconds.
- [ ] **Step 5: Write `server/main.ts`.** Start with ports 8443 and 8080, then print the PC address. If a port is busy, name it and exit with code 1.
- [ ] **Step 6: Check in a desktop browser.** Run `npm start`, open `http://localhost:8080`. Expected: two QR codes and no console errors.
- [ ] **Step 7:** Commit: `Add phone and PC test pages`.

### Task 4: Test on real phones

**Files:**
- Create: `docs/device-test-results.md`
- Modify: `README.md` (how to run, the Wi-Fi requirement, and the certificate warning)

- [ ] **Step 1:** The project owner runs `npm start` with the PC and both phones on the same Wi-Fi. If Windows Firewall asks, they allow Node on private networks only.
- [ ] **Step 2: Android:** scan code 1, accept the certificate warning, tap **Start**, make 10 swings.
- [ ] **Step 3: iPhone:** the same with code 2. If the page loads but stays on `Connecting`, open `/cert`, install the profile, turn on full trust for it in Settings, and retry.
- [ ] **Step 4:** Run both phones together for 2 minutes. Lock and unlock one to check that it rejoins.
- [ ] **Step 5:** Record phone models, OS versions, whether trust was needed, messages per second, round-trip time and swings seen.

**Pass:** both phones connected together, at least 50 messages per second each, typical round trip under 50 ms, and a clear speed peak for at least 9 of 10 swings per phone.

**If the iPhone fails even with the certificate trusted:** stop and bring the tunnel option back to the project owner. Do not build it unasked.

**Afterwards:** if the iPhone needed the certificate trusted, tell the owner how to remove it. Anyone who obtained `certs/key.pem` could impersonate websites to that phone while it is trusted.

- [ ] **Step 6:** Commit: `Record device test results`.
