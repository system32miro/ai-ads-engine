import { loadGatewayConfig } from "./config.js";
import { buildGatewayServer } from "./server.js";

const config = loadGatewayConfig();
const app = buildGatewayServer({ config });

await app.listen({ port: config.port, host: config.host });

