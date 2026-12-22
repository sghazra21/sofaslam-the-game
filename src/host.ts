import type { HostMessage, ServerMessage } from './shared/messages.ts';

/** Keeps the PC page joined to its phones, rejoining the same room after a reload or dropout. */
export function connectHost(receive: (message: ServerMessage) => void, lost: (why: 'retrying' | 'replaced') => void) {
  let ws: WebSocket;
  const open = () => {
    const url = new URL('/ws?role=host', location.href.replace(/^http/, 'ws'));
    const resume = sessionStorage.getItem('room');
    if (resume) url.searchParams.set('resume', resume);
    ws = new WebSocket(url);
    ws.onmessage = (e) => {
      const message = JSON.parse(e.data) as ServerMessage;
      if (message.type === 'room') sessionStorage.setItem('room', message.resume);
      receive(message);
    };
    ws.onclose = (e) => {
      if (e.code === 4001) return lost('replaced');
      lost('retrying');
      setTimeout(open, 1500);
    };
  };
  open();
  return (message: HostMessage) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
  };
}
