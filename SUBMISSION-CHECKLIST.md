# Submission checklist

## Verified locally

- Commerce catalogue, filters, cart, lifecycle and cancellation.
- Itemized previews and confirmation-based order placement.
- Local stdio and Streamable HTTP MCP tools, tested with the MCP SDK client.
- Genie tool traces, streamed search replies, follow-up edits and order history suggestions.
- Saved demo food preferences and budget checks.
- Live status events and optional single-process file persistence.
- Automated API, MCP, persistence and browser checks.

## Still required before submission

- [ ] Account signup, login, saved addresses and individual user profiles.
- [ ] Per-user remote MCP integration and the competition's `POST /api/eval/token` contract.
- [ ] Complete the competition's remaining guardrail requirements and validate the full system.
- [ ] Improve unavailable-dish outcomes and rerun the browser evaluation. The latest run has four failed cases and one unassessed case.
- [ ] Publish a public GitHub repository created after the brief unlocks.
- [ ] Deploy a working service that stays available through 31 January.
- [ ] Verify the deployed application with a real MCP client and complete the submission form.

The account and remote access work requires a developer qualified to implement those portions. The current MCP HTTP process is for local development and should not be published as the competition endpoint.

## Before publishing

Run `npm ci`, `npm test`, `npm run eval` and `npm run eval:browser`. Review the individual failures in the JSON reports. Keep the README and architecture notes aligned with the final implementation.

After the remaining work is complete, create the public repository on GitHub, push the project and deploy the completed Node application to a host with persistent storage. Verify the live URL and competition checklist before submitting. Links lock after submission.
