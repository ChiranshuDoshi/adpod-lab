import { once } from 'node:events';
import { createApp } from '../src/app.js';

/** Start the server on a free port and stop it when the test ends. */
export async function startLab(t, options) {
  const server = createApp(options);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}
