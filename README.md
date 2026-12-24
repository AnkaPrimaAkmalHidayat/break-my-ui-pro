# BreakMyUI Pro 2.0

[Download the skill ZIP](https://github.com/AnkaPrimaAkmalHidayat/break-my-ui-pro/releases/download/v2.0.0/break-my-ui-pro-2.0.zip) · [Agent instructions](skills/break-my-ui-pro/SKILL.md) · [Releases](https://github.com/AnkaPrimaAkmalHidayat/break-my-ui-pro/releases)

Isolate a CSS overflow, keep the bug reproducible in a small HTML file, and check whether a proposed fix also works on the original page.

![The same long name tested with the original style, a wrapping probe and a candidate fix](docs/repro.png)

The demo checkout overflowed by 523 pixels on a 320 px viewport. The first wrapping rule left that overflow unchanged. The candidate cleared it. Repro Engine keeps the smaller example only when the measured responses match across the selected widths.

## Install the skill

Download `break-my-ui-pro-2.0.zip` from the release and extract it into a folder called `break-my-ui-pro` in your agent's skills directory. The folder should contain `SKILL.md` and `scripts/`. Install one version at a time because both use the same skill name. The included [checksum](SHA256SUMS.txt) applies to the skill ZIP.

## Run the demo from a checkout

Use Node.js 20 or newer. From a trusted clone of the matching tag, install Playwright and its Chromium headless browser. The following commands download public dependencies.

```sh
npm install --no-save --package-lock=false --ignore-scripts playwright@1.62.1
npx playwright install chromium --only-shell
node skills/break-my-ui-pro/scripts/audit.mjs --demo --out demo-audit
node skills/break-my-ui-pro/scripts/report.mjs demo-audit
node skills/break-my-ui-pro/scripts/repro.mjs --demo --audit demo-audit --case 320-name --out demo-case
node skills/break-my-ui-pro/scripts/evidence.mjs demo-case --pdf
```

Use fresh result directories for each run. If your agent copies scripts into a temporary directory, point `NODE_PATH` to the absolute path of the trusted `node_modules` folder.

Open `demo-case/index.html` for the comparison or `demo-audit/index.html` for the full 50-case matrix. The evidence folder includes a PDF and a Markdown issue draft.

## Verify the installation

Run `node check.cjs` for the local audit and reproduction checks. Tests use temporary directories and a local HTTP server.

## Scope and privacy

Use synthetic data on a trusted loopback preview. A real page can execute application code. Only the classic audit supports explicitly approved remote HTTPS pages. Review screenshots, text and styles before sharing. The offline example preserves measured layout behavior and omits the running application.

See [the original Agent Fieldkit notice](skills/break-my-ui-pro/NOTICE.md) for attribution and the terms covering the reused portions.
