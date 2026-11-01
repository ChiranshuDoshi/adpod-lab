import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 8080);
// Loopback by default. Set HOST=0.0.0.0 to reach the lab from a TV on your network.
const host = process.env.HOST ?? '127.0.0.1';
createApp().listen(port, host, () => console.log(`AdPod Lab on http://localhost:${port}`));
