import { SqliteStore } from '@adpod/telemetry';
import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 8080);
// Loopback by default. Set HOST=0.0.0.0 to reach the lab from a TV on your network.
const host = process.env.HOST ?? '127.0.0.1';

const store = new SqliteStore(process.env.LAB_DB ?? 'data/lab.db');
const server = createApp({ store });
server.listen(port, host, () => console.log(`AdPod Lab on http://localhost:${port}`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close(async () => { await store.close(); process.exit(0); });
    server.closeAllConnections();
  });
}
