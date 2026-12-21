# Architecture

## Commerce

`server.js` serves the web app and JSON API. `catalogue.js` loads the supplied restaurants and dishes. The API calculates totals from catalogue prices, checks saved demo food preferences, and simulates order status from elapsed time. Status changes are pushed to the browser through server-sent events.

Cart, profile and order state is in memory by default. An optional local JSON file retains state for a single process. Confirmation previews expire after five minutes and are tied to the reviewed cart contents.

## Shared tools

`commerce-tools.js` defines typed inputs and outputs and dispatches commerce operations. `mcp-server.js` registers those handlers with the MCP SDK. `mcp-local.js` provides stdio and `mcp-http.js` provides a local Streamable HTTP adapter. The web app calls the same handlers through the Genie API.

## Genie

`public/planner.js` implements deterministic food search and follow-up parsing. Search responses stream as newline-delimited JSON events. The browser renders tool activity and text chunks, and opens a review dialog before order placement. The planner does not use an external language model.

## Evaluation

The smoke suite covers commerce, persistence and MCP flows. The scripted evaluations exercise planner-to-API behavior. The Playwright suite drives the browser UI with simulated users and records individual checks. See the README for results and limitations.

## Remaining work

The application still uses a shared demo profile. Account integration, per-user remote MCP and the competition test-token contract remain incomplete. The local file store is designed for one process. Public deployment and the competition walkthrough remain outstanding.
