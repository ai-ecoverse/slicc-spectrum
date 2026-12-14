# slicc-spectrum

SLICC's `<slicc-terminal>` (wterm) and app UI on Spectrum and dockview, on a typed model (`src/model/`), a dummy (`src/dummy/`) and a kernel model (`src/kernel/`).

- `npm run lint`, `npm run test:unit` (happy-dom, gitignored `test/unit/`).
- No comments anywhere. Changed lines in `src/` need 100% unit coverage.
- Integration tests specify behaviour: each behaviour change adds one; a fix's test fails on the old code. README.md is for people: update it when what users see or type changes.
- Locally run only the test files you touch: `npm run test:file -- test/integration/<name>.test.mjs`. `npm test` is for CI.
- No React. Import Spectrum components one by one.
- Fixtures are invented, except SLICC's own sprinkles (`src/dummy/sprinkles/`).
- Tests use slicc-shared-web's CDP harness (`test/integration/chrome.mjs`); UI page: `test/integration/page/ui/`.
- Keep `data-id`, `data-action`, `data-surface` and `slot="status"` stable: embedders (slicc-bios) test on them.
