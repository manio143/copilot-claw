# PBI-6.3 Test Plan

## Functional Core Tests
No new pure functions added; UI behavior is client-side JavaScript within a static HTML file.

## Integration Tests
Existing integration tests cover the WebSocket protocol and web server behavior from PBI-6.2. No new automated tests added for the static HTML asset.

## Manual Validation
- Load the web UI and confirm:
  - User messages render as right-aligned bubbles.
  - Assistant messages render markdown and stream deltas.
  - Reasoning sections are collapsed by default and expand on click.
  - Tool call cards show running/success/failure states and collapse after completion.
  - Approval requests render with Allow/Deny buttons and send `approval_response`.
  - Theme toggle persists via localStorage.
  - Stop button sends `abort` while generating.
  - Auto-scroll sticks to bottom unless user scrolls up.
  - Desktop notifications fire when tab is hidden.

## Automated Validation
- `npm run build`
- `npm test`
- `npm run type-check`
- `npm run lint`
