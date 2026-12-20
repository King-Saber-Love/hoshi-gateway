import { createServer } from 'node:http';

import { loadConfig } from './config.js';
import { createContext } from './context.js';
import { createRouter } from './router.js';

const config = loadConfig();
if (config.configCreated) {
  console.warn(`[hoshi-gateway] created ${config.configPath} with a generated admin password`);
}
if (config.bootstrapAdmin.password === 'change-me') {
  console.warn('[hoshi-gateway] default admin password is in use; change config/gateway.json');
}

const context = createContext(config);
const server = createServer(createRouter(context));

server.on('error', (error) => {
  console.error('[hoshi-gateway] server error:', error);
  process.exitCode = 1;
});

server.listen(config.port, config.host, () => {
  const address = server.address();
  const actualPort = address && typeof address === 'object' ? address.port : config.port;
  console.log(`hoshi-gateway listening on http://${config.host}:${actualPort}`);
});

function shutdown() {
  server.close(() => {
    context.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
