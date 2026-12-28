# USA Map Work Distribution on Online Pi Boards (P-066)

Date: 2026-12-28. The online Pi boards `pi03`, `pi05`, and `pi10` were reached
over Tailscale SSH as `infra@<board>`. All three run Node.js v26.15.1 and have
a clone of `foodienod` at `~/work/foodienod`. They have no Lean, Android SDK,
or Xcode, so they received plain-Node packets: the shared contract/data parity
checks, source/wiring checks for their platform, and the proof file/theorem
checks. Lean, Gradle, and Xcode runs stayed on the Mac.

## Commands

```bash
# Mac: push first so the boards can pull
git push origin main

# On each board (pi05 needed a detached checkout of origin/main; see below)
cd ~/work/foodienod
git pull --ff-only origin main      # pi03 and pi10 were on main
node scripts/usa-map-pi-check.mjs --role web       # pi03
node scripts/usa-map-pi-check.mjs --role proofs    # pi03
node scripts/usa-map-pi-check.mjs --role android   # pi05
node scripts/usa-map-pi-check.mjs --role ios       # pi10
```

The script is `scripts/usa-map-pi-check.mjs` (plain ESM, Node 18+ compatible,
no dependency install). It checks `shared/*.json` values and counts, parity of
the Android and iOS resource copies, the platform's required files and wiring
tokens, the platform test names, and the Lean proof files (51 + 20 theorems,
no `sorry`, README maps 444 total, gate scripts listed).

## Results

| Board | Role | Commit checked | Passed | Failed | Exit | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| pi03 | web | `236817c` | 103 | 0 | 0 | main; pulled `236817c` |
| pi03 | proofs | `236817c` | 50 | 0 | 0 | 51 theorems in `UsaMap.lean`, 20 in `UsaSeedData.lean`, 444 mapped |
| pi05 | android | `236817c` | 97 | 0 | 0 | first run failed: local clone was on `map/pi05-android` (clean worktree, branch kept), so `git pull --ff-only origin main` refused; fetched and detached at `origin/main`, then passed |
| pi10 | ios | `236817c` | 83 | 0 | 0 | main; pulled `236817c` |
| **Total** | | | **333** | **0** | | |

Raw logs on the Mac: `/tmp/usa-pi-pi03-web.log`, `/tmp/usa-pi-pi03-proofs.log`,
`/tmp/usa-pi-pi05-android.log`, `/tmp/usa-pi-pi10-ios.log`.

## Work split

| Board | Packet | Output checked by the board |
| --- | --- | --- |
| pi03 | Shared contract and data, web rules/ZK/Freenet/server wiring, proofs file and theorem counts | 103 web checks, 50 proof checks |
| pi05 | Android task packet: shared data copies, Gradle/Compose wiring, Kotlin rule/ZK/relay/UI tokens, test names | 97 checks |
| pi10 | iOS task packet: SwiftPM/Bow/MapLibre wiring, Swift rule/ZK/relay/UI tokens, test names, resource copies | 83 checks |

The boards did not run Lean, Gradle, or Xcode. Those checks ran on the Mac:
`npm run check` 59/59, `npm run proof` 444 theorems, `npm run build` exit 0,
headless Chrome flow passed, Android 13/13 unit tests + debug APK, iOS
Simulator 14/14 tests + generic build. See `doc/verification.md` section 45.

## Follow-up

- pi05's old branch `map/pi05-android` is still in its clone; the checkout was
  moved to a detached `origin/main` for this check.
- To rerun later: `git fetch origin main && git checkout --detach origin/main
  && node scripts/usa-map-pi-check.mjs --role <role>` on any board.
