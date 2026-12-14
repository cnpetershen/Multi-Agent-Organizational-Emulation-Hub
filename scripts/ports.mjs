import { createServer } from 'node:net';

/** Probe one TCP port without keeping it bound and without touching an existing listener. */
export function probePort(port, host = '127.0.0.1') {
  return new Promise((done) => {
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
      done('unknown');
      return;
    }
    const server = createServer();
    const onError = (error) => {
      server.removeListener('listening', onListening);
      done(error.code === 'EADDRINUSE' ? 'occupied' : 'unknown');
    };
    const onListening = () => {
      server.removeListener('error', onError);
      server.close(() => done('available'));
    };
    server.once('error', onError);
    server.once('listening', onListening);
    try {
      server.listen({ host, port, exclusive: true });
    } catch {
      done('unknown');
    }
  });
}

/** Ask the OS for one bindable loopback port, then release it for the caller. */
export function bindFreePort(host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen({ host, port: 0, exclusive: true }, () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      server.close((error) => error ? reject(error) : resolve(port));
    });
  });
}

/**
 * Use the preferred port when it is free, otherwise fall back to an OS-assigned port.
 * Vite treats `--port 0` as "port not set" and falls back to 5173, so callers must bind the
 * chosen number explicitly instead of assuming port zero reaches every server.
 */
export async function pickFreePort({ preferred = 0, host = '127.0.0.1' } = {}) {
  if (Number.isInteger(preferred) && preferred > 0 && await probePort(preferred, host) === 'available') {
    return preferred;
  }
  return bindFreePort(host);
}
