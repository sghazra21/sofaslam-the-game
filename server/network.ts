import { createSocket } from 'node:dgram';

/** This PC's address on the home network. Connecting a UDP socket picks the right adapter and sends nothing. */
export function getLanAddress(): Promise<string> {
  if (process.env.HOST_IP) return Promise.resolve(process.env.HOST_IP);
  return new Promise((done) => {
    const socket = createSocket('udp4');
    const finish = (address: string) => {
      socket.close();
      done(address);
    };
    socket.on('error', () => finish('127.0.0.1'));
    socket.connect(53, '8.8.8.8', () => finish(socket.address().address));
  });
}
