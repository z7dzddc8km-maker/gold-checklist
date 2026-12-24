# Gold Vault

A phone page that scans gold, explains any setup, checks your rules and keeps a journal. It never places trades.

- `brain.js`: the trading rules, risk checks and XP. The five steps are an assumed version of the strategy.
- `research.js`: the optional Claude researcher and fact checker. Uses the visitor's own key, kept on their phone.
- `app.js`, `app.css`, `index.html`: the page. Built-in checklist rules are the `RULES` list in `app.js`.
- `claude-sdk.js`: a bundled copy of the `@anthropic-ai/sdk` package.

When a file changes, raise the `?v=` numbers in `index.html` (and in `research.js` for the SDK).
