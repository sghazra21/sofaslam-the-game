import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import { join } from 'node:path';
import { getCertificate } from './certificate.ts';
import { serveFiles } from './files.ts';
import { getLanAddress } from './network.ts';
import { createRelay } from './relay.ts';

const root = join(import.meta.dirname, '..');
const dist = join(root, 'dist');
if (!existsSync(join(dist, 'index.html'))) {
  console.error('The game is not built yet. Run: npm run play');
  process.exit(1);
}
const files = serveFiles(dist);

function fail(error: NodeJS.ErrnoException) {
  console.error(error.code === 'EADDRINUSE' ? `Port already in use. Is Sofa Slam already running? (${error.message})` : error);
  process.exit(1);
}

if (process.env.PORT) {
  // Hosted: the hosting provider adds HTTPS in front.
  const relay = createRelay(null);
  const server = createServer(files).on('error', fail);
  relay.attach(server);
  server.listen(Number(process.env.PORT), '0.0.0.0', () => console.log(`Sofa Slam hosted on port ${process.env.PORT}`));
} else {
  const address = await getLanAddress();
  const certificate = getCertificate(join(root, 'certs'), address);
  const phoneBase = `https://${address}:8443`;
  const relay = createRelay(phoneBase);
  const pc = createServer(files).on('error', fail);
  const phones = createSecureServer(certificate, (req, res) => {
    if (req.url !== '/cert') return void files(req, res);
    res.writeHead(200, {
      'content-type': 'application/x-x509-ca-cert',
      'content-disposition': 'attachment; filename="sofa-slam.crt"',
    });
    res.end(certificate.cert);
  }).on('error', fail);
  relay.attach(pc);
  relay.attach(phones);
  pc.listen(8080, 'localhost', () => console.log('Play on this PC:  http://localhost:8080'));
  phones.listen(8443, '0.0.0.0', () => console.log(`Phones connect to: ${phoneBase} (scan the code in the game)`));
}
