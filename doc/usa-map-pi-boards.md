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

## Results (P-070, commit `43ea00f`)

| Board | Role | Commit checked | Passed | Failed | Exit | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| pi03 | web | `43ea00f` | 208 | 0 | 0 | main; pulled `43ea00f` over Tailscale SSH |
| pi03 | proofs | `43ea00f` | 60 | 0 | 0 | 51 theorems in `UsaMap.lean`, 20 in `UsaSeedData.lean`, 444 mapped |
| pi05 | android | `43ea00f` | 179 | 0 | 0 | fetched and detached at `origin/main` (clone stays on detached HEAD) |
| pi10 | ios | `43ea00f` | 166 | 0 | 0 | main; pulled `43ea00f` |
| **Total** | | | **613** | **0** | | |

The P-066 baseline on `236817c` was pi03 web 103/0 and proofs 50/0, pi05
android 97/0, pi10 ios 83/0 (total 333/0). The P-070 run added the mailbox
contract values (price 1000 micros / 30 days, 50000 trial, caps, ECDH-P256 +
HKDF-SHA256 + AES-256-GCM), the new web files (`web/mailbox.ts`,
`server/usa-mailboxes.js`) and routes, the Board / Mailboxes tab and
mailbox UI tokens on all three platforms, the mailbox tests, and the CDP
mailbox flow tokens.

## Work split (P-070)

| Board | Packet | Output checked by the board |
| --- | --- | --- |
| pi03 | Shared contract/data parity, mailbox contract values, web rules/mailbox/ZK/relay store/server routes/render/client wiring, mailbox web tests, CDP mailbox tokens, proofs file and theorem counts | 208 web checks, 60 proof checks |
| pi05 | Android task packet: shared data copies, Gradle/Compose wiring, Kotlin mailbox rule/ZK/relay/UI tokens, mailbox test names | 179 checks |
| pi10 | iOS task packet: SwiftPM/Bow/MapLibre wiring, Swift mailbox rule/ZK/relay/UI tokens, mailbox test names, resource copies | 166 checks |

The boards did not run Lean, Gradle, or Xcode. Those checks ran on the Mac:
`npm run check` 65/65 (22 USA web tests), `npm run proof` 444 theorems,
`npm run build` exit 0, headless Chrome flow passed (including the mailbox
create/pay/decrypt/renew/locked flow), Android 17/17 unit tests + debug APK
installed on the emulator, iOS 18/18 Simulator tests + Sample installed and
launched. See `doc/verification.md` section 49.

## Follow-up

- pi05's old branch `map/pi05-android` is still in its clone; the checkout was
  moved to a detached `origin/main` for this check.
- To rerun later: `git fetch origin main && git checkout --detach origin/main
  && node scripts/usa-map-pi-check.mjs --role <role>` on any board.

## Results (P-071, commit `941aa6c`)

| Board | Role | Passed | Failed |
| --- | --- | --- | --- |
| pi03 | web | 250 | 0 |
| pi03 | proofs | 60 | 0 |
| pi05 | android | 187 | 0 |
| pi10 | ios | 174 | 0 |
| **Total** | | **671** | **0** |

The P-071 run added the payment provider layer: `server/payments/index.js`,
`stripe.js`, `demo.js`, and `options.js`; the payment routes and wallet
functions; provider funding fields and top-up tokens on web, Android, and
iOS; the new payment web tests; the CDP top-up tokens; and the docs records.
The P-070 baseline on `43ea00f` was 613/0 (web 208, android 179, ios 166,
proofs 60).

## Work split (P-071)

| Board | Packet | Output checked by the board |
| --- | --- | --- |
| pi03 | Payment provider registry/Stripe/demo/options files, mailbox store payment functions, payment routes, web funding/top-up UI tokens, web payment tests, CDP top-up tokens, proofs file and theorem counts | 250 web checks, 60 proof checks |
| pi05 | Android task packet: shared data copies, Gradle/Compose wiring, Kotlin funding/top-up models, relay/state/UI tokens | 187 checks |
| pi10 | iOS task packet: SwiftPM/Bow/MapLibre wiring, Swift funding/top-up models, relay/controller/view tokens, resource copies | 174 checks |

The boards did not run Lean, Gradle, or Xcode. Those checks ran on the Mac:
`npm run check` 69/69 (26 USA web tests), `npm run proof` 444 theorems,
`npm run build` exit 0, headless Chrome flow passed (including the demo
top-up button and credit to $5.048), Android 17/17 unit tests + debug APK
built, iOS 18/18 Simulator tests + Sample build succeeded. Live Stripe card
payment was not run (no Stripe keys). See `doc/verification.md` section 50.

## Results (P-072, commit `496872d`)

| Board | Role | Passed | Failed |
| --- | --- | --- | --- |
| pi03 | web | 272 | 0 |
| pi03 | proofs | 60 | 0 |
| pi05 | android | 188 | 0 |
| pi10 | ios | 175 | 0 |
| **Total** | | **695** | **0** |

The P-072 run added the Circle USDC provider (`server/payments/circle.js`), the
provider registry/default selection, the `/pay/circle/<id>` checkout page,
`/api/usa/payments/<id>`, the return/sync flow, `.env.example`, the Circle web
test, and the removal of the Sample boards chip section on web, Android, and
iOS. The script now checks Circle files/tokens, checkout routes/tokens, and
that the chip section is absent in each platform. The P-071 baseline on
`941aa6c` was 671/0 (web 250, android 187, ios 174, proofs 60).

## Work split (P-072)

| Board | Packet | Output checked by the board |
| --- | --- | --- |
| pi03 | Circle provider/registry, checkout page and payment routes, web return/sync tokens, sample-chip removal, Circle web test, updated Pi and CDP check tokens, docs records, proofs files and theorem counts | 272 web checks, 60 proof checks |
| pi05 | Android task packet: shared data copies, Gradle/Compose wiring, removed sample-chip row and updated funding text/tokens | 188 checks |
| pi10 | iOS task packet: SwiftPM/Bow/MapLibre wiring, removed sample-chip property/view and updated funding text/tokens, resource copies | 175 checks |

The boards did not run Lean, Gradle, or Xcode. These ran on the Mac:
`npm run check` 70/70 (27 USA web tests), `npm run proof` 444 theorems,
`npm run build` exit 0, headless Chrome flow passed with zero sample chips or
Sample boards heading and demo credit to $5.048, Android 17/17 unit tests +
sample APK built, iOS 18/18 Simulator tests + Sample build succeeded. Live
Circle USDC payment was not run (no `CIRCLE_API_KEY`). See
`doc/verification.md` section 51.

## Results (P-073, commit `22d36be`)

| Board | Role | Commit checked | Passed | Failed | Exit | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| pi03 | web | `22d36be` | 272 | 0 | 0 | main; pulled `22d36be` over Tailscale SSH |
| pi03 | proofs | `22d36be` | 60 | 0 | 0 | 51 theorems in `UsaMap.lean`, 20 in `UsaSeedData.lean`, 444 mapped |
| pi05 | android | `22d36be` | 188 | 0 | 0 | fetched and detached at `origin/main` |
| pi10 | ios | `22d36be` | 175 | 0 | 0 | main; pulled `22d36be` |

The P-073 run added `USA_DATA_DIR`, the `underpaid` flag fix on failed
checkouts, `scripts/usa-map-circle-local-check.mjs` (local check against a mock
Circle API with a made-up test key), and the P-073 records. The P-072 baseline
on `496872d` was 695/0 (web 272, proofs 60, android 188, ios 175); the P-073
run is also 695/0. The boards did not run the local Circle check or any real
Circle call; that check ran on the Mac: 48 passed, 0 failed, and the real
Circle sandbox returned 401 for the made-up key. See `doc/verification.md`
section 52.

## Re-run (P-073, commit `4479b5c`)

After the local relay on port 4173 was found running old code (started before
`496872d`), the web bundle was rebuilt and the relay restarted. The boards
were synced to `4479b5c` (docs-only commit after `22d36be`) and the same
checks were re-run:

| Board | Role | Commit checked | Passed | Failed | Exit | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| pi03 | web | `4479b5c` | 272 | 0 | 0 | main; pulled `4479b5c` over Tailscale SSH |
| pi03 | proofs | `4479b5c` | 60 | 0 | 0 | 51 theorems in `UsaMap.lean`, 20 in `UsaSeedData.lean`, 444 mapped |
| pi05 | android | `4479b5c` | 188 | 0 | 0 | fetched and detached at `origin/main` |
| pi10 | ios | `4479b5c` | 175 | 0 | 0 | main; pulled `4479b5c` |
| **Total** | | | **695** | **0** | | |

No code changed in `4479b5c`, so the counts match the `22d36be` run.

## Results (P-074, commit `51435f2`)

| Board | Role | Commit checked | Passed | Failed | Exit | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| pi03 | web | `51435f2` | 272 | 0 | 0 | main; pulled `51435f2` over Tailscale SSH |
| pi03 | proofs | `51435f2` | 60 | 0 | 0 | 51 theorems in `UsaMap.lean`, 20 in `UsaSeedData.lean`, 444 mapped |
| pi05 | android | `51435f2` | 188 | 0 | 0 | fetched and detached at `origin/main` |
| pi10 | ios | `51435f2` | 175 | 0 | 0 | main; pulled `51435f2` |
| **Total** | | | **695** | **0** | | |

The P-074 run removed the demo trial credit (contract `mailbox.trialMicros`
is 0 on web, Android, and iOS), added `mailboxNameTaken` and duplicate-name
rejection in the relay store, added the mailbox key block and temporary
howto to the Mailboxes tab, and added `doc/mailbox-howto.md`. The boards ran
the updated Pi check script; the browser flow ran on the Mac with
`node scripts/usa-map-cdp-check.mjs http://127.0.0.1:4173` (passed) and the
fresh-relay API check passed. A real paid top-up still needs a Stripe
test-mode or Circle sandbox key. See `doc/verification.md` section 53.

## Re-run (P-074, commit `157598a`)

After the CDP check script was updated, the boards pulled `157598a`:
pi03 web 272/0 and proofs 60/0, pi05 android 188/0, pi10 ios 175/0 (695/0).
No app code changed between `51435f2` and `157598a`.

## Results and work split (P-075, commit `f02d78c`)

The P-075 work was broken down so the boards run their own role checks after
pulling the pushed commit:

| Board | Role packet | Commands | Pass when |
| --- | --- | --- | --- |
| pi03 | Web contract/price parity, web rules/render/client tokens (payment box, Save key to Passwords, `$0.01`), relay store price/error tokens, web test names, Lean proof files and theorem counts | `git pull --ff-only origin main && node scripts/usa-map-pi-check.mjs --role web && node scripts/usa-map-pi-check.mjs --role proofs` | 0 failed |
| pi05 | Android contract copy price 10000, credential dependency (`androidx.credentials`), `CreatePasswordRequest`/`saveMailboxKeyToPasswordManager` tokens, `mailboxKeyExportJson`, Kotlin rule test price | `git fetch origin main && git checkout --detach origin/main && node scripts/usa-map-pi-check.mjs --role android` | 0 failed |
| pi10 | iOS contract copy price 10000, Security framework `saveMailboxKeyToPasswords` + `kSecAttrSynchronizable`, Save key button, Swift rule test price | `git pull --ff-only origin main && node scripts/usa-map-pi-check.mjs --role ios` | 0 failed |

## Results (P-075, commit `f02d78c`)

| Board | Role | Commit checked | Passed | Failed | Exit | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| pi03 | web | `f02d78c` | 276 | 0 | 0 | main; pulled `f02d78c` over Tailscale SSH |
| pi03 | proofs | `f02d78c` | 60 | 0 | 0 | 51 theorems in `UsaMap.lean`, 20 in `UsaSeedData.lean`, 444 mapped |
| pi05 | android | `f02d78c` | 193 | 0 | 0 | fetched and detached at `origin/main` |
| pi10 | ios | `f02d78c` | 177 | 0 | 0 | main; pulled `f02d78c` |
| **Total** | | | **706** | **0** | | |

The P-075 run checked the $0.01 contract price in all copies, the payment
box and password-manager key saving tokens on web, Android, and iOS, and the
updated CDP check tokens. The Mac also ran `npm run check` 70/70, the CDP flow
on port 4173 (passed, zero console errors), Android `./gradlew
:usamap:testDebugUnitTest` (BUILD SUCCESSFUL), and iOS package tests (18/18).

## Results (P-076, commit `676f6f2`)

After the push of `676f6f2`, the boards pulled the commit and ran their role
checks:

| Board | Role | Commit | Passed | Failed | Notes |
| --- | --- | --- | --- | --- | --- |
| pi03 | web, proofs | `676f6f2` | 286 + 60 | 0 | main; pulled `676f6f2` |
| pi05 | android | `676f6f2` | 193 | 0 | fetched and detached at `origin/main` |
| pi10 | ios | `676f6f2` | 177 | 0 | main; pulled `676f6f2` |
| **Total** | | | **716** | **0** | |

The P-076 run checked the new `unconfigured` payment provider file and token,
the client note for a relay with no payment key, and the updated test and
static check tokens on web, Android, and iOS. The Mac also ran `npm run check`
71/71, `npx vite build` exit 0, a no-key relay check (top-up refused, wallet
$0), and the demo-mode CDP flow on port 4173 (passed, zero console errors). A
real Stripe card top-up was not run because no Stripe key is available here.
