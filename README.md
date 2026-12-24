# Gold Signal

A phone page that shows gold trade signals with reasons, checks risk and keeps a journal. It never places trades.

- `brain.js`: strategies, risk checks and XP. Sweep, Pullback and Breakout are assumed versions, not proven ones.
- `research.js`: the optional Claude researcher and fact checker. Uses the visitor's own key, kept on their phone.
- `app.js`, `app.css`, `index.html`: the page.
- `claude-sdk.js`: a bundled copy of the `@anthropic-ai/sdk` package.
- `font-*.woff2`: Chakra Petch, under the SIL Open Font License (`font-LICENSE.txt`).

Past test: PAXG prices for the 90 days to 24 Dec 2026, one trade at a time, $0.30 cost per trade, news ignored.
Average result per trade, as a share of the amount risked: Sweep -0.05, Pullback -0.03, Breakout -0.15.

When a file changes, raise the `?v=` numbers in `index.html` (and in `research.js` for the SDK).
