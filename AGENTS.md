# wortschatz

## Autonomous issue agent

Adding the `agent-run` label to a fully specified issue starts
`.github/workflows/issue-agent.yml`, which runs the headless OpenCode agent
`.opencode/agent/issue-implementer.md`. `ready-for-agent` is a marker only: it
records that the issue is specified and starts nothing. The workflow shows
`agent-running` while a run is in flight and clears it when the run ends. A run
whose issue still has open same-repo blockers (GitHub's native dependencies) is
skipped before the agent starts: it removes `agent-run`, comments the blocking
issues, and asks the reader to add `agent-run` again once they close. Otherwise
the agent edits the working tree only; the workflow commits, pushes
`feature/<n>-<slug>`, and opens a pull request that says `Closes #<n>`. The
agent never merges or closes anything, and a failed run comments the failure and
applies `ready-for-human`. See
[ADR-0006](docs/adr/0006-autonomous-issue-agent.md).
Secret setup is in [`docs/OPERATOR-STEPS.md`](docs/OPERATOR-STEPS.md) §8:
`OPENCODE_API_KEY` and a fine-grained `AGENT_GITHUB_TOKEN` (contents,
pull-request, and issue write).

## Dependency updates

Dependabot proposes dependency updates weekly, configured in
[`.github/dependabot.yml`](.github/dependabot.yml). Patch and minor bumps arrive
grouped per ecosystem; majors arrive alone. Three rules matter day to day:
**Playwright** always travels solo behind the lockstep checklist; **Node**
majors are a manual job; and only patch/minor npm development dependencies and
GitHub Actions updates may arm auto-merge — never a production dependency,
Playwright, Docker, or an issue-agent pull request. The policy and its
deliberate deferrals are [ADR-0032](docs/adr/0032-dependency-update-policy.md),
the merge boundary is [ADR-0004](docs/adr/0004-branch-protection-main.md), and
the human-only settings are in
[`docs/OPERATOR-STEPS.md`](docs/OPERATOR-STEPS.md) §10.

## German UI copy

All user-facing strings are German and hardcoded inline. Write new copy in the
recorded voice and follow the preferred/avoided terms in
[`docs/ux-copy.md`](docs/ux-copy.md); the decision is
[ADR-0007](docs/adr/0007-german-ui-copy-voice.md).

## Visual regression tests

Vitest + happy-dom stays the fast behavior layer (`npm test`). A separate
Playwright layer renders the production client in Chromium and compares
full-page screenshots against committed baselines; it never runs as part of
`npm test`, the Docker build or the issue agent. See
[ADR-0020](docs/adr/0020-browser-visual-regression-seam.md).

- `npm run test:visual` — build and serve the production client, then run the
  116-row screenshot matrix, twelve ARIA snapshots and seven flow tests.
- `npm run test:visual:update` — accept intended visual changes. Run this only
  for a deliberate UI change and review the changed PNGs in the pull request;
  never run it just to make a red job green.
- Baselines live in `e2e/__screenshots__/` (PNG) and `e2e/__aria__/` (YAML) and
  are committed. Update and verify them inside the pinned container so local
  and CI pixels match:

  ```sh
  docker run --rm --ipc=host --user "$(id -u):$(id -g)" -e HOME=/tmp \
    -v "$PWD":/work -w /work \
    mcr.microsoft.com/playwright:v1.66.0-noble \
    bash -lc 'npm ci && npm run test:visual:update'
  ```

  Use `npm run test:visual` in the same image to verify without updating. The
  image tag must match `@playwright/test` in `package.json`.

- The suite freezes the page clock, pins `de-DE` / `Europe/Berlin` and
  `reducedMotion`, disables animations, uses no masks, and fails on any network
  request outside the preview origin. A flaky screenshot is a fixture or app
  defect: fix it at the source rather than adding a retry or mask.
- The `visual` CI job is additive and required; workflow files are human-owned
  (ADR-0006 §5), so adding it is a human step.

## Agent skills

Skills are vendored here, not installed globally: `.agents/skills/` holds the
skill files and `skills-lock.json` pins their source and hashes. Refresh with
`npx skills update` and commit the diff. `npx skills list` shows what is
installed and `npx skills check` verifies the files against the lock.

Two sources are vendored:

- **`mattpocock/skills`** — engineering, workflow, research and writing skills
  (for example `tdd`, `code-review`, `diagnosing-bugs`, `domain-modeling`,
  `grilling`, `research`, `prototype`, `triage` and `writing-for-agents`). The
  repo-specific conventions they consume are in `docs/agents/`.
- **`jakubkrehel/skills`** — interface and design skills:
  - `better-interface` orchestrates a cross-discipline review through
    `better-accessibility`, `better-layout`, `better-writing`,
    `better-typography`, `better-colors`, `better-ui` and `better-motion`.
  - `interface-review` reviews a branch, pull request or uncommitted change
    for introduced and regressed interface problems.
  - `viewport-audit` checks layouts across viewports and browsers.
  - `state-machine`, `variant` and `break` render a component in isolation to
    inspect its states, compare alternatives and stress-test scenarios.
  - `build-design` builds UI from a Figma file or design image and
    `explain-interface` explains how an existing interface was built.
  - `afk` works through the project on a local branch while you are away, and
    `upskill` proposes skills, hooks and automations that would save time.

### Issue tracker

Issues and specs live as GitHub issues in `thom404/wortschatz`, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Worktree sessions

`docs/agents/worktrees.md` has the create, dependency, check and cleanup recipe.
