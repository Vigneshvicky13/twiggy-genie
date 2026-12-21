# Walkthrough practice

## Start the demo

Run `npm start` and open http://localhost:3000. In a second terminal, run `npm run mcp` for the local HTTP adapter.

## Explain the flow

1. `catalogue.js` loads the supplied restaurant and dish IDs.
2. `public/planner.js` interprets search preferences and ranks matching meals.
3. `commerce-tools.js` contains the tool definitions and commerce handlers used by Genie and MCP.
4. `server.js` calculates cart totals and checks saved food preferences.
5. The review shows the current cart. A confirmed preview is required for placement, and the preview expires after five minutes.
6. Order status advances over time and the browser receives updates through server-sent events.

## Practice questions

**When does Genie ask a question?** It asks for a dish or cuisine when a request is vague, offers alternatives when an exact match is unavailable, and requests review before ordering.

**What happened in an evaluation failure?** Case 15 asked for chicken biryani in Delhi. The matching catalogue had no open restaurant serving that exact dish. Genie offered alternatives. The browser evaluation still marks the original request as unavailable.

**What did the evaluation measure?** The browser suite exercised 39 cases, with 35 passes and 4 failures. One case was unassessed. The results cover selected UI outcomes with simulated orders.

**What are the limitations?** The agent is a deterministic planner. The local profile is shared, and the application lacks the competition's complete account and remote MCP integration. Catalogue labels cannot establish real-world allergen safety.

## Verify before the interview

Run `npm test`, `npm run eval` and `npm run eval:browser`. Read the latest JSON reports and the submission checklist. Practice explaining the code in your own words.
