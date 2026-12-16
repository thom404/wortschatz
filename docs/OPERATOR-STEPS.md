# Operator steps: exposing wortschatz.phanthom.cc

Reproducible steps to put the game live behind the homelab Traefik, per #25.
The compose file in this repo (`compose.yaml`) already carries the final
timetagger-pattern labels; `compose.local.yaml` stays the untouched localhost
harness.

## 1. File provider: the `chain-wortschatz` chain

Add to the Traefik file provider's `middlewares-chains.yml` (shared homelab
config, not part of this app's compose):

```yaml
http:
  chains:
    chain-wortschatz:
      middlewares:
        - middlewares-rate-limit
        - middlewares-https-redirectscheme
        - middlewares-secure-headers
        - middlewares-compress
```

Notes:

- `middlewares-rate-limit` is avg 100 / burst 50; if the shared homelab's
  existing declaration differs from that, update it for this chain.
- `tls=true` plus an explicit `traefik.http.routers.wortschatz-rtr.tls.certresolver=dns-cloudflare`
  — the entrypoint's default certresolver alone does not trigger ACME issuance
  for a new domain on Traefik 3.7 (the resolver only scans HostSNI rules); the
  explicit label is what made the `wortschatz.phanthom.cc` certificate issue.
- No chain-level CSP: the app serves its own minimal
  `Content-Security-Policy` on its static responses (#24).
- No `ddns-allowlist` anywhere in the chain — remote players (colleagues on
  other networks) must be able to join. #11 decided this.

## 2. Per-host TLS entrypoint line (Traefik start command)

Add the per-host TLS entry for the `https` entrypoint to the Traefik
container's start command, so HTTP/2 connection coalescing (421s) and
`sniStrict` never surprise you:

```text
--entrypoints.https.http.tls.domains[32].main=wortschatz.${DOMAIN}
```

The `domains[32]` index must be the next free slot in the operator's list.
This work is in the shared Traefik container — it cannot live in this app's
compose file. Mark in Traefik's start command where the line is placed and
bump the index following the existing operator convention.

## 3. Deploy the compose file

```sh
mkdir -p ~/Docker/production/wortschatz
cp compose.yaml ~/Docker/production/wortschatz/
cd ~/Docker/production/wortschatz
```

The compose file needs an `.env` in that directory (same convention as the
other homelab services) providing:

- `DOMAIN=phanthom.cc`

The compose file carries no `build:`: production never builds on the deploy
host. `compose.yaml` pins a pulled image reference to an exact
`sha-<full-sha>` tag from the CI publish flow (#27):

```yaml
image: ghcr.io/thom404/wortschatz:sha-<full-sha>
```

Then run the standard refresh:

```sh
docker compose pull
docker compose up -d
```

`docker compose pull` fetches the pinned `sha-<full-sha>` image straight from
GHCR — the same fully verified artifact CI built on a merge to main
(#27) — with no build step on the host. `:latest` stays reserved for casual
pulls and is never pinned in production.

That `pull` + `up -d` pair is the standard refresh used below.

Since #29 (ADR-0005), the _bump of the pin itself is automated_ by the
pull-based updater (§7): every merge to `main` publishes
`sha-<full-merge-sha>` under `ghcr.io/thom404/wortschatz` (#27) and the
poller re-pins this server-side `compose.yaml` to exactly that sha, pulls,
restarts and verifies the public `/healthz` answers with the same sha. This
repo's `compose.yaml` stays the deployment mold; the pin state on the server
moves with it. Manual pre-emptive pin bumps still work (per the §3 flow) and
the next poller tick re-pins over them.

The container is stateless (PORT env, no volume); no backup or homepage
labels apply.

## 4. Reload Traefik

```sh
docker restart traefik
```

(or the homelab's usual reload mechanism) so it re-reads the file provider
with the new chain and entrypoint line.

## 5. DNS

No change needed: the wildcard CNAME already covers `wortschatz.phanthom.cc`
and `www.wortschatz.phanthom.cc` (the apex A record is kept current by
ddclient, #9, #11). The router rule matches both hosts, so Traefik obtains a
bundled SAN certificate for both and the `www` host does not fall back to the
self-signed default certificate (which browsers reject under the
`includeSubDomains` HSTS header).

## 6. Verify the deep link live

Open `https://wortschatz.phanthom.cc/r/<code>` from a browser on an external
network. Expected: TLS padlock, no 421/no HTTP→HTTPS hiccup, and the client
lands in the join screen pre-filled with the room code. Repeat once from
the LAN to confirm the `middlewares-rate-limit`
does not throttle normal play.

## 7. Auto-deploy: pull-based poller on the server (#29, ADR-0005)

Deploys are now self-driven by the server. CI (the `Image` workflow) builds
the image from each merge to `main` and pushes it to GHCR — it never contacts
this box (no SSH key, no reachability, no Actions secrets for deploy; the
repo went public in ADR-0004 so pulls work anonymously). A small poller runs
on the host:

- every 15 minutes (`Persistent=true` so it catches up after offline spells):
  `docker manifest inspect ghcr.io/thom404/wortschatz:latest` (cheap, no
  layer transfer) is compared against the digest marker in
  `~/.local/state/wortschatz/latest-digest`;
- on a fresh digest: pull `latest`, read the image's own
  `org.opencontainers.image.revision` label (set by CI to the exact merge
  commit), re-pin this server's `compose.yaml` `image:` line to
  `sha-<merge-sha>`, then the standard refresh (`docker compose pull` +
  `up -d`);
- verify `https://wortschatz.phanthom.cc/healthz` answers 200 with
  `{"ok":true,"sha":"<merge-sha>"}` — the same sha as the deploy;
- on pull/restart/verify failure: restore the previous pin, roll the
  container back, and leave the systemd unit failed for you to see — the
  last-good container keeps running.

### One-time install (root, on the server)

```sh
# from a checkout of this repo (or curl from raw.githubusercontent):
cp deploy/wortschatz-update.sh /usr/local/bin/wortschatz-update
chmod +x /usr/local/bin/wortschatz-update
cp deploy/wortschatz-update.service deploy/wortschatz-update.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now wortschatz-update.timer
systemctl list-timers wortschatz-update.timer
```

The first tick deploys whatever `latest` is in GHCR (the digest marker starts
empty and falls through "digest changed"). Defaults live in the script:
`COMPOSE_DIR=~/Docker/production/wortschatz`,
`SERVICE_URL=https://wortschatz.phanthom.cc`,
`VERIFY_TIMEOUT=60`; override any of them via a drop-in
(`systemctl edit wortschatz-update` → `[Service] Environment=…`) without
touching the script.

### Operating an existing install

- Trigger out-of-band: `systemctl start wortschatz-update.service`
  (redeploy whatever `latest` carries right now). CI-side trigger: `gh
workflow run Image --repo thom404/wortschatz` — it rebuilds `latest` at the
  current `main` sha and the next tick deploys it.
- Watch: `journalctl -u wortschatz-update -f` (deploy history: every pin
  change, every verify, every rollback is logged).
- Health identity: `curl -fsS https://wortschatz.phanthom.cc/healthz` reports
  the exact build live behind the URL; the updater only records success when
  that answer matches the image it just pinned.
- Manual rollback (§3): re-pin the `image:` line to any previous
  `sha-<full-sha>` and run the standard refresh — but note the next
  successful poller tick re-pins forward to the newest digest again; to keep
  an older version in place, stop the timer until you're ready.

## 8. Autonomous issue agent: one-time secret setup (#60, ADR-0006)

The `Issue agent` workflow (`.github/workflows/issue-agent.yml`) runs a headless
OpenCode agent when a human adds the `agent-run` label to an issue. The
`ready-for-agent` label is a marker only and starts nothing, and the workflow
shows `agent-running` while a run is in flight. It needs two
Actions secrets, set once by hand in the repository settings
(`Settings → Secrets and variables → Actions → New repository secret`). The
workflow cannot create them.

1. **`OPENCODE_API_KEY`** — an OpenCode Go subscription key, used to run the
   model `opencode-go/deepseek-v4.1-flash`. Get it from the OpenCode Go console
   (`/connect` → _OpenCode Go_) and paste the `oc_sk_…` value.
2. **`AGENT_GITHUB_TOKEN`** — a fine-grained personal access token scoped to
   **only** `thom404/wortschatz`, with **Contents: Read and write**,
   **Pull requests: Read and write**, and **Issues: Read and write**. This
   identity is what pushes the branch and opens the pull request, so the `CI`
   workflow starts on it and the required `checks` status reports (ADR-0004).

Two labels must also exist in the repository (`Issues → Labels`):
**`agent-run`** — the command that starts a run — and **`agent-running`**, the
status marker the workflow adds while a run is in flight. The workflow cannot
create them, and a run cannot start without the trigger label.

Until both secrets exist, a run fails immediately and the failure step applies
`ready-for-human`. Smoke-test the workflow with
`gh workflow run "Issue agent" --field issue=<n>` (the manual trigger accepts
an issue number and does not require the `agent-run` label).

## 9. Service-worker kill switch (#259, ADR-0029)

A bad service worker can be neutralised without shipping a browser change.
Set the documented flag on the `wortschatz` service in the server-side
`compose.yaml` (the deployment copy, not this repo's mold) and recreate the
container:

```yaml
environment:
  - PORT=3000
  - WORTSCHATZ_SERVICE_WORKER_KILL_SWITCH=1
```

`true` works as well; any other value or an unset variable leaves the real
build worker in place. Then run the standard refresh:

```sh
docker compose pull
docker compose up -d
```

The auto-deploy poller only rewrites the `image:` pin, so the flag stays set
across deploys until you remove it. On their next visit the browser fetches
the replacement worker, which deletes every cache and unregisters itself. The
player sees no message: the app keeps working as an online website, but the
installed app no longer opens offline — without a network the player gets the
browser's error page instead of Home. Remove the variable and recreate the
container to serve the real worker again; every player's app registers it
again on the next visit.

## 10. Dependency updates: Dependabot setup (#297, #315, ADR-0032, ADR-0004)

The version-update policy lives in
[`.github/dependabot.yml`](../.github/dependabot.yml) and
[ADR-0032](adr/0032-dependency-update-policy.md); the merge boundary is
[ADR-0004](adr/0004-branch-protection-main.md). The files are committed; the
following switches and the label are repository settings and must be applied by
hand (`Settings → …`). The **Issue agent** token has contents, pull-requests and
issues only, so settings are not its job.

### One-time switches

1. **Dependabot alerts.** `Settings → Code security and analysis → Dependabot
alerts → Enable`. This surfaces advisories outside the weekly schedule.
2. **Automated security fixes.** In the same section, enable
   **Dependabot security updates**. Security pulls skip the cooldown and the
   weekly window by GitHub's design.
3. **The `dependencies` label.** `Issues → Labels → New label`, name
   `dependencies`. Every bot pull request carries it and is assigned to
   `thom404`; if the label is missing, the pull requests arrive unlabelled.
4. **Allow auto-merge.** `Settings → General → Pull requests` → **Allow
   auto-merge**. The selective bot merge arms native auto-merge; with the
   switch off, the auto-merge workflow fails and every bot pull request waits
   for a human.

No repository secret is needed for the bot pull requests. The auto-merge
workflow is committed at
[`.github/workflows/dependabot-auto-merge.yml`](../.github/workflows/dependabot-auto-merge.yml);
the `Protect main` ruleset is unchanged and the workflow is not a required
check.

### Selective auto-merge (#315)

The workflow arms GitHub's native auto-merge (squash). It is eligible only
when the pull request is authored by `dependabot[bot]`, targets `main`, carries
patch or minor updates only, and:

- **npm:** every dependency is `direct:development`; no group member may be a
  production or indirect dependency.
- **GitHub Actions:** patch and minor updates are in scope. Dependabot
  classifies actions as `direct:production` because the ecosystem has no
  development split; they run in CI and never in the production image.
- **Never:** `@playwright/test`, Docker, majors, npm production dependencies
  (`ws`), any group containing one, and any branch with a commit by someone
  other than `dependabot[bot]`.

The issue agent's pull requests are never eligible: the author gate admits only
`dependabot[bot]`.

Operationally:

- The job is not a required check. If it cannot arm, it fails red in the
  Actions tab and the pull request simply waits; it never blocks a manual
  merge.
- A non-eligible pull request ends green and unarmed, with no comment or label.
- **Hold a pull request** by disabling auto-merge on it (`Disable auto-merge`
  in the merge box, or `gh pr merge <n> --disable-auto`). A later push that
  makes it ineligible disarms it automatically.
- Auto-merge still waits for the ruleset: `checks` and `visual`, strict.
- A bot pull request that falls behind `main` waits instead of merging. Its
  next Dependabot rebase (or `@dependabot rebase`) re-arms the checks.
- The merge is attributed to `github-actions[bot]`, so the `push`-triggered
  `Image` workflow does not run: the production image and the poller's deploy
  stay at the previous commit until the next human merge. That is intended for
  dev-only changes, which are pruned from the image.

### Smoke test without waiting a week

1. Open `Insights → Dependency graph → Dependabot` and press
   **Check for updates** once. This runs the configuration immediately instead
   of waiting for Monday 06:00 `Europe/Berlin`.
2. Expected on the first run, given the drift in the ticket:
   - one solo `@playwright/test` pull request (it is excluded from the npm
     group);
   - four solo npm major pull requests (`typescript`, `vitest`, `vite`,
     `vite-plugin-pwa`);
   - one grouped npm patch/minor pull request;
   - one `ws` lock-drift fix.
3. On each pull request, confirm the `dependencies` label and the `thom404`
   assignee. A missing label means the label does not exist yet; a missing
   assignee means the account is not a collaborator.
4. The Actions and Docker entries should start quiet: workflow actions are
   floating major tags and the base image is current.
5. After the check, confirm the first scheduled run in the Dependabot log on
   the following Monday. A scheduled pull request that never arrives means the
   schedule block or the repository switch is wrong, not that there were no
   updates.

### Day-to-day review

- Patch and minor bumps arrive grouped per ecosystem; review the group as one
  routine pull request. A dev-only npm or Actions group may merge itself once
  green; a group with a production dependency waits for you.
- A red **Dependabot auto-merge** run means the workflow could not arm, not
  that `checks` or `visual` failed. The pull request is still waiting for a
  human.
- Majors arrive alone; close or postpone one without disturbing the group.
- **Playwright** is always solo. Do not merge it until the manifest, the CI
  container tag and the AGENTS.md recipe name the same version (the
  `npm test` coherence test fails otherwise) and the **Screenshot baselines**
  were regenerated inside the new pinned image, with every changed PNG
  reviewed.
- **Node** majors never arrive from the bot. A Node jump touches the engine
  range, the CI Node version, both Dockerfile stages and a local image build;
  do it by hand.

### After merging a bot pull request

Every npm pull request rewrites the same lockfile, so merging one leaves its
siblings conflicted. Dependabot rebases them at its next check — by default the
next Monday run — so without an extra step the remaining pull requests show
`DIRTY` for up to a week.

- After a merge, press **Check for updates** again, or comment
  `@dependabot rebase` on each remaining pull request.
- When two pull requests target the same dependency (the first run produced two
  vitest pull requests), close the duplicate with a note instead of rebasing
  both. `@dependabot recreate` on the survivor recomputes the transitive set
  against the current lockfile.
