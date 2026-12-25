# BreakMyUI Pro 3.0

[Download the skill ZIP](https://github.com/AnkaPrimaAkmalHidayat/break-my-ui-pro/releases/download/v3.0.0/break-my-ui-pro-3.0.zip) · [Agent instructions](skills/break-my-ui-pro/SKILL.md) · [Releases](https://github.com/AnkaPrimaAkmalHidayat/break-my-ui-pro/releases)

Find combinations of width, text length, type scale and content that break a web component. Compare five CSS candidates, then replay the failures after the app changes.

![Failure DNA showing a combined layout failure and seven passing controls](docs/discovery.png)

On the included checkout fixture, a 14-character title clipped by 64 px at 320 px and 200% text scale. All seven simpler combinations passed. With seed 41, the search produced 48 trials. Additional controls brought the comparison to 57 cases, with nine failures. These numbers depend on the browser, fonts and fixture.

[Download 2.0 with Repro Engine](https://github.com/AnkaPrimaAkmalHidayat/break-my-ui-pro/releases/download/v2.0.0/break-my-ui-pro-2.0.zip) · [Compare 2.0 and 3.0](https://github.com/AnkaPrimaAkmalHidayat/break-my-ui-pro/compare/v2.0.0...v3.0.0)

## Install the skill

Download `break-my-ui-pro-3.0.zip` from the release and extract it into a folder called `break-my-ui-pro` in your agent's skills directory. The folder should contain `SKILL.md` and `scripts/`. Install one version at a time because both use the same skill name. The included [checksum](SHA256SUMS.txt) applies to the skill ZIP.

## Run the demo from a checkout

Use Node.js 20 or newer. From a trusted clone of the matching tag, install Playwright and its Chromium headless browser. The following commands download public dependencies.

```sh
npm install --no-save --package-lock=false --ignore-scripts playwright@1.62.1
npx playwright install chromium --only-shell
node skills/break-my-ui-pro/scripts/explore.mjs --demo --out demo-bag
node skills/break-my-ui-pro/scripts/impact.mjs --demo --run demo-bag
node skills/break-my-ui-pro/scripts/profile.mjs demo-bag --pdf
```

Use fresh result directories for each run. If your agent copies scripts into a temporary directory, point `NODE_PATH` to the absolute path of the trusted `node_modules` folder.

Open `demo-bag/profile.html`. Under **Fix impact**, compare unresolved failures, new flags and movement in nearby elements. Candidate CSS runs in disposable browser pages. Review it before editing the application.

![CSS candidates ranked by observed effects on the sample checkout](docs/comparison.png)

### Replay failures and test a search interaction

```sh
node skills/break-my-ui-pro/scripts/explore.mjs --demo --fixed --history demo-bag --out demo-retest
node skills/break-my-ui-pro/scripts/profile.mjs demo-retest
node skills/break-my-ui-pro/scripts/journey.mjs --demo --out demo-search
```

Use the **Memory** tab of `demo-retest/profile.html` to see which failures cleared. Open `demo-search/journey.md` for the search fixture, including slow responses, request loss, blocked images and incomplete JSON. Only run interaction checks against an authorized, disposable, read-only search flow.

The original audit and Repro Engine remain available. See [SKILL.md](skills/break-my-ui-pro/SKILL.md) for the verified reduction workflow. Width refinement can miss narrow failure bands. The text probes use a single visible text leaf and the selected font. Review screenshots and test the real app on relevant devices.

### Optional Rust planner

The default JavaScript path needs no compiler. To build the optional planner and ranker from reviewed source, run `rustc --edition 2021 -O skills/break-my-ui-pro/scripts/engine.rs -o bm-engine`. Use an .exe suffix on Windows. Supply the absolute executable path with `--engine` on both explore and impact. Browser work runs in Playwright.

## Verify the installation

Run `node check.cjs` for the local audit and reproduction checks. Run `node verify-3.cjs` for the new search and regression checks. Tests use temporary directories and a local HTTP server.

## Scope and privacy

Use synthetic data on a trusted loopback preview. A real page can execute application code. Only the classic audit supports explicitly approved remote HTTPS pages. Review screenshots, text and styles before sharing. The offline example preserves measured layout behavior and omits the running application.

See [the original Agent Fieldkit notice](skills/break-my-ui-pro/NOTICE.md) for attribution and the terms covering the reused portions.

## Which skill should I use?

| If you want to… | Start here |
| --- | --- |
| Stop retrying failed fixes and decide which test to run next | [AI Debug Memory](https://github.com/AnkaPrimaAkmalHidayat/ai-debug-memory) |
| Resume a coding session and see which files changed | [Agent Memory](https://github.com/AnkaPrimaAkmalHidayat/agent-memory) |
| Find and reproduce responsive layout bugs with Playwright | [BreakMyUI Pro](https://github.com/AnkaPrimaAkmalHidayat/break-my-ui-pro) |

Each works independently. To combine them, record a failing BreakMyUI case as a test ID in AI Debug Memory, then save the case ID in an Agent Memory handoff. Another session in the same worktree can reopen the evidence.
