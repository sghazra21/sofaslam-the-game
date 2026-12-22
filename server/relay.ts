import { randomBytes } from 'node:crypto';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { readHostMessage, readPhoneMessage, type ServerMessage, type Slot } from '../src/shared/messages.ts';

type Room = {
  resume: string;
  tokens: [string, string];
  host: WebSocket | null;
  phones: [WebSocket | null, WebSocket | null];
  expiry?: NodeJS.Timeout;
};

const MAX_ROOMS = 500;
const MAX_PER_SECOND = 40;
const secret = () => randomBytes(16).toString('base64url');

/** Joins each PC page to its two phones. `phoneBase` is the address phones should open, or null to use the page's own. */
export function createRelay(phoneBase: string | null, { keepRoom = 60_000, beat = 2000 } = {}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 512 });
  const rooms = new Map<string, Room>();
  const seats = new Map<string, { room: Room; slot: Slot }>();
  const delay = new WeakMap<WebSocket, number>();
  const missed = new WeakMap<WebSocket, number>();

  const tell = (room: Room, message: ServerMessage) => room.host?.send(JSON.stringify(message));

  function watch(ws: WebSocket) {
    let sent = 0;
    const ping = () => {
      const count = missed.get(ws) ?? 0;
      if (count >= 3) return ws.terminate();
      missed.set(ws, count + 1);
      sent = performance.now();
      ws.ping();
    };
    ws.on('pong', () => {
      missed.set(ws, 0);
      delay.set(ws, (performance.now() - sent) / 2);
    });
    ws.on('error', () => ws.terminate());
    const timer = setInterval(ping, beat);
    ws.on('close', () => clearInterval(timer));
    ping();
  }

  function endRoom(room: Room) {
    rooms.delete(room.resume);
    for (const token of room.tokens) seats.delete(token);
    for (const phone of room.phones) phone?.close(4002, 'game closed');
  }

  function joinHost(ws: WebSocket, resume: string | null) {
    let room = rooms.get(resume ?? '');
    if (!room) {
      if (rooms.size >= MAX_ROOMS) return ws.close(1013, 'server full');
      room = { resume: secret(), tokens: [secret(), secret()], host: null, phones: [null, null] };
      rooms.set(room.resume, room);
      seats.set(room.tokens[0], { room, slot: 0 });
      seats.set(room.tokens[1], { room, slot: 1 });
    }
    const joined = room;
    clearTimeout(joined.expiry);
    const old = joined.host;
    joined.host = ws;
    old?.close(4001, 'opened in another tab');
    tell(joined, { type: 'room', tokens: joined.tokens, resume: joined.resume, phoneBase });
    for (const slot of [0, 1] as const) tell(joined, { type: 'phone', slot, connected: !!joined.phones[slot] });
    ws.on('message', (data) => {
      const message = readHostMessage(String(data));
      if (message) joined.phones[message.slot]?.send(JSON.stringify(message));
    });
    ws.on('close', () => {
      if (joined.host !== ws) return;
      joined.host = null;
      joined.expiry = setTimeout(() => endRoom(joined), keepRoom);
      joined.expiry.unref();
    });
  }

  function joinPhone(ws: WebSocket, { room, slot }: { room: Room; slot: Slot }) {
    const old = room.phones[slot];
    room.phones[slot] = ws;
    old?.close(4001, 'another phone took over');
    tell(room, { type: 'phone', slot, connected: true });
    let second = 0;
    let count = 0;
    ws.on('message', (data) => {
      const now = Math.floor(performance.now() / 1000);
      if (now !== second) [second, count] = [now, 0];
      if (++count > MAX_PER_SECOND || room.phones[slot] !== ws) return;
      const message = readPhoneMessage(String(data));
      if (!message) return;
      if (message.type === 'swing') message.age += (delay.get(ws) ?? 0) + ((room.host && delay.get(room.host)) ?? 0);
      tell(room, { ...message, slot });
    });
    ws.on('close', () => {
      if (room.phones[slot] !== ws) return;
      room.phones[slot] = null;
      tell(room, { type: 'phone', slot, connected: false });
    });
  }

  function upgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    const refuse = (status: string) => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    socket.on('error', () => socket.destroy());
    const url = URL.parse(req.url ?? '', 'http://localhost');
    if (url?.pathname !== '/ws') return refuse('404 Not Found');
    // Browsers always send Origin, so another website cannot open a socket here.
    const { origin, host } = req.headers;
    if (origin && URL.parse(origin)?.host !== host) return refuse('403 Forbidden');
    const isHost = url.searchParams.get('role') === 'host';
    const seat = seats.get(url.searchParams.get('token') ?? '');
    if (!isHost && !seat) return refuse('401 Unauthorized');
    wss.handleUpgrade(req, socket, head, (ws) => {
      watch(ws);
      if (isHost) joinHost(ws, url.searchParams.get('resume'));
      else joinPhone(ws, seat!);
    });
  }

  return {
    attach: (server: Server) => void server.on('upgrade', upgrade),
    close: () => wss.clients.forEach((ws) => ws.terminate()),
  };
}
