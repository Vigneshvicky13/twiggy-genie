# Twiggy Genie

A food discovery and ordering prototype built with Node.js, the supplied Twiggy catalogue, and the MCP TypeScript SDK.

## Run locally

Use Node.js 20 or newer.

```powershell
npm ci
npm start
```

Open http://localhost:3000. The default demo state lives in memory. To retain carts, preferences and orders across restarts, set `TWIGGY_DATA_FILE` to a local file path before starting the API. The file store is intended for one local process.

## Local MCP

With the commerce API running, open a second terminal and run

```powershell
npm run mcp
```

## Remote MCP & Authentication

The main server (`server.js`) serves the web app, Commerce API, user auth, and the authenticated Streamable HTTP MCP endpoint at `/mcp` with per-user bearer token isolation.

### User Auth Endpoints
- `POST /api/auth/signup` — `{ email, password, name?, address?, city?, diet?, allergens?, budget? }` -> `{ token, user }`
- `POST /api/auth/login` — `{ email, password }` -> `{ token, user }`
- `GET /api/auth/me` — requires `Authorization: Bearer <token>` -> `{ user }`
- `POST /api/auth/logout` — revokes bearer token

### Eval Test Token (`POST /api/eval/token`)
To create a fresh isolated user with specific dietary/allergen/budget guardrails and get a bearer token for `/mcp`:

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

Response: `{"token":"tw_..."}`

Pass this token in the `Authorization: Bearer <token>` header when connecting any MCP client to `http://localhost:3000/mcp` (or your deployed URL + `/mcp`). Requests to `/mcp` without a valid bearer token return `401`.

The SDK registers search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order and order_history. A preview expires after five minutes and must still match the cart at placement. Orders above ₹2,000 need an additional confirmation.

## Genie

Genie streams search replies and displays tool calls. It uses the same commerce tool handlers as MCP. Its deterministic planner supports food preferences, named dishes, quantities, swaps, alternatives, cart review and order confirmation. Order status is pushed to the page through server-sent events. Past non-cancelled orders can be used for `my usual` suggestions.

Saved dietary, listed-allergen and budget preferences are checked on cart changes and order placement. Catalogue labels and limited ingredient-name matching cannot verify real-world food safety or cross-contact.

## Tests

```powershell
npm test
npm run eval
npm run eval:catalogue
npm run eval:browser
```

The browser suite uses installed Google Chrome and a temporary local server. For bundled Chromium, install it with `npx playwright install chromium` and set `PLAYWRIGHT_BUNDLED=1` before running the suite.

Evaluation reports are written to `eval-order-flow-results.json`, `eval-commerce-results.json` and `browser-eval-results.json`. The browser suite exercises the actual UI with simulated orders. Its checks cover selected outcomes and use scripted user responses.

The most recent browser run assessed 39 of 40 cases, with 35 passes, 4 failures and 1 unassessed case. The failures were requests without an exact available dish. The suite also checks the alternative response in those cases. Average UI actions were 7.49 and average latency was 676 ms. No paid model was used. Latency varies by machine. The scripted API evaluation passed 39 measured cases and left one unassessed. These figures do not establish full task success.

## Dataset and submission status

The original dataset and IDs are under `data/twiggy_genie_v1`. See `ARCHITECTURE.md` and `SUBMISSION-CHECKLIST.md` for the design and remaining requirements.
