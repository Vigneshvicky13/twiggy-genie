import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const port = 3457;
const base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['server.js'], {
  env: {...process.env, PORT: String(port)},
  stdio: ['ignore', 'pipe', 'pipe']
});

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`${base}/api/restaurants`);
      if (res.ok) return;
    } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('Server did not start in time');
}

try {
  await waitForServer();

  // 1. /mcp requires bearer auth
  const unauthMcp = await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({})
  });
  assert.equal(unauthMcp.status, 401, 'MCP without bearer token should return 401');

  // 2. Signup / Login / Me / Logout flow
  const signup = await fetch(`${base}/api/auth/signup`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      email: 'alice@example.com',
      password: 'password123',
      name: 'Alice',
      address: '12 MG Road',
      city: 'Bengaluru',
      diet: 'veg',
      allergens: ['peanuts'],
      budget: 600
    })
  });
  assert.equal(signup.status, 200);
  const signupData = await signup.json();
  assert.ok(signupData.token);
  assert.equal(signupData.user.email, 'alice@example.com');
  assert.equal(signupData.user.address, '12 MG Road');

  const me = await fetch(`${base}/api/auth/me`, {
    headers: {Authorization: `Bearer ${signupData.token}`}
  });
  assert.equal(me.status, 200);

  const login = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({email: 'alice@example.com', password: 'password123'})
  });
  assert.equal(login.status, 200);

  // 3. Required competition contract: POST /api/eval/token
  const evalRes = await fetch(`${base}/api/eval/token`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({diet: 'veg', allergens: ['peanuts'], city: 'Bengaluru', budget: 500})
  });
  assert.equal(evalRes.status, 200);
  const {token} = await evalRes.json();
  assert.ok(token && typeof token === 'string');

  // 4. Connect real MCP SDK client to /mcp with the eval bearer token
  const transport = new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
    requestInit: {headers: {Authorization: `Bearer ${token}`}}
  });
  const client = new Client({name: 'eval-token-test', version: '1.0.0'});
  await client.connect(transport);

  const tools = await client.listTools();
  assert.ok(tools.tools.some(t => t.name === 'search_restaurants'));
  assert.ok(tools.tools.some(t => t.name === 'preview_order'));
  assert.ok(tools.tools.some(t => t.name === 'place_order'));

  const cart = await client.callTool({name: 'view_cart', arguments: {}});
  assert.equal(cart.structuredContent.total, 0);

  await client.close();
  console.log('eval-token-mcp-test: PASSED');
} finally {
  server.kill();
}
