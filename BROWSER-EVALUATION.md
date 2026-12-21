# Browser evaluation

Manual browser verification against the local Twiggy Genie application.

| Check | Result |
| --- | --- |
| Open Chaat Hub 1 menu | Pass |
| Add Chettinad Chicken with vegetarian preference saved | Rejected as expected |
| Add Rava Upma (Regular) | Cart showed one item at ₹228 |
| Open order review | Dialog showed item, quantity and ₹228 total |
| Return to cart | No order placed |
| Remove test item | Cart returned to ₹0 |

The saved demo preferences during this check were vegetarian, peanut avoidance and a ₹1,000 budget. The test item was removed after verification.

This is a browser smoke check covering one flow. It does not verify all 40 intents, order submission, cancellation or external MCP behavior.
