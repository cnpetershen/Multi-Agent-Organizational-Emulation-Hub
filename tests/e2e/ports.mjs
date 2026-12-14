import { createServer } from 'node:net';

/** Refuse occupied ports so a test never tries to replace an existing listener. */
export function assertPortAvailable(port) {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', (cause) => {
      reject(new Error(`Browser test cannot bind 127.0.0.1:${port} (${cause.code})`, { cause }));
    });
    probe.listen({ port, host: '127.0.0.1', exclusive: true }, () => {
      probe.close((error) => error ? reject(error) : resolve());
    });
  });
}
