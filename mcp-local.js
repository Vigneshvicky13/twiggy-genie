import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {createCommerceMcpServer} from './mcp-server.js';
const server=createCommerceMcpServer(process.env.TWIGGY_API_URL||'http://localhost:3000');
await server.connect(new StdioServerTransport());
