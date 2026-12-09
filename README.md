# LSP6 controller transaction playground

**Live: <https://lukso-network.github.io/tools-lsp6-controller-testing/>**

A small, self-contained web dApp for testing Universal Profile wallets (the Universal Profile app's in-app browser, or any
wallet that injects an EIP-1193 provider). Each button sends one LSP6
controller-related transaction (`eth_sendTransaction` from the test Universal Profile to itself), so the app shows its
**transaction confirmation window**. Use it to screenshot and review every confirmation screen.

- 84 scenarios in 10 groups (A–I, K). See [SCENARIOS.md](./SCENARIOS.md) for the full list, the expected confirmation UI and
  the "app may not render this well" notes.
- Made for the LUKSO Testnet (chain 4201 / `0x1069`) test profile `0x7F88f355fbDAF681C7B8341DFFD02375ab5A0ed2`.
  The page reads the controllers live (`getDataBatch` via `eth_call` through the injected provider) and computes every
  transaction from that state.
- No build step and no CDN. ethers v6.13.5 is bundled in `vendor/ethers.min.js` (MIT, see `vendor/ethers-LICENSE.md`).
- Originally built for the controller transaction screens of the Universal Profile mobile app
  ([universalprofile-mobile-app#1228](https://github.com/universal-everything/universalprofile-mobile-app/pull/1228) and earlier).

## Use it

Open <https://lukso-network.github.io/tools-lsp6-controller-testing/> in the wallet's in-app browser (direct link to one scenario: `https://lukso-network.github.io/tools-lsp6-controller-testing/?s=K01`).
It is a static site deployed with GitHub Pages from `main`; there is nothing to build.

## Run locally

```sh
node serve.mjs          # port 8740
node serve.mjs 8750     # another port
```

The server has no dependencies, listens on `0.0.0.0` and serves only this folder. It rejects path traversal,
hidden files and other file types (403). Stop it with Ctrl+C.

## Open it in the iOS simulator

1. Start the server (above). The iOS simulator shares the Mac's network, so the page is at `http://127.0.0.1:8740/`.
2. In the Universal Profile app (dev client), select the test profile on **LUKSO Testnet**.
3. Open the in-app browser and enter `http://127.0.0.1:8740/` (for a direct link to one scenario: `http://127.0.0.1:8740/?s=C07`).
4. Tap **Connect** and approve the connection in the app. The page shows the profile, the chain, the KeyManager (owner) and
   the live controller list with permissions, AllowedCalls and AllowedERC725YDataKeys decoded.
5. Pick a scenario (scroll, tap a group chip, or type an ID such as `c7` / `H05` in the jump box), tap **Send**, and take
   the screenshot of the confirmation window.
   - **SAFE TO SIGN** (green): only touches the disposable controllers. Signing it is harmless.
   - **REJECT ONLY** (red): touches an existing controller, profile data or ownership. **Reject it in the app.**
6. The card shows the last result for that scenario (tx hash, "Rejected in app", or the error). Results are kept in
   `localStorage`. "Raw keys / values / expected UI" shows exactly what is sent.

### Safety rails

- Sending is disabled unless the chain is `0x1069` **and** the connected profile is the test profile. Add `?anyProfile=1`
  to override both checks (a warning stays visible). LUKSO mainnet (`0x2a`) is always blocked.
- "Existing controller" scenarios target the controller chosen in the dropdown under the controller list. The default is
  index 0, never index 1 (index 1 is probably this device's own controller; only H04/H05 target it on purpose).
- At send time the page re-reads the chain and rebuilds the transaction. If a scenario that was shown as SAFE is now
  REJECT ONLY, the page does not send it.
- A scenario is shown as SAFE only if the page's own check confirms that it writes nothing but LSP6 keys of the
  disposable controllers and keeps every other controller unchanged.
- Before sending, the page decodes the calldata with ethers and compares it with the intended writes.

### Parameters

| Parameter | Effect |
|---|---|
| `?s=<ID>` | Scroll to and highlight a scenario, e.g. `?s=B03`. |
| `?anyProfile=1` | Allow a profile other than the test profile and chains other than 4201 (never mainnet). |
| `?lsp7=<address>` | The LSP7 token K01 sends 1 unit of (default: the profile's first `LSP5ReceivedAssets[]` entry). |
| `?lsp7Amount=<raw units>` | How many units K01 sends (default 1). |

## Security model

- The page holds **no keys and no secrets**. Every transaction is created by the page and signed (or rejected) in your own
  wallet; the page only calls the injected provider (`eth_requestAccounts`, `eth_call`, `eth_sendTransaction`).
- **LUKSO mainnet is always blocked.** By default sending only works on LUKSO Testnet for the test profile above;
  `?anyProfile=1` allows other Testnet profiles.
- The addresses in the code are public Testnet addresses: the test profile, its controllers, and "disposable" controller
  addresses that nobody holds a key for. K01/K03 send tiny Testnet amounts to a fixed Testnet address.
- No network calls besides your wallet, no analytics, no CDN. Results are stored only in your browser's `localStorage`.
  On-chain values are rendered as text (no `innerHTML`).
- Forks are welcome for testing other wallets; change `TEST_PROFILE` in `lsp6.js` to your own Testnet profile.

## Self-check

```sh
npm install
npm run check
```

After `npm install` this needs no network. It checks the constants copied into `lsp6.js` against `@lukso/lsp6-contracts`,
`@lukso/lsp-smart-contracts`, `@erc725/erc725.js` and ethers. Then it builds every scenario against five mocked profile
states (the test profile's two real controllers, plus states with the disposable controllers present). For each build it:

- ABI-decodes the calldata with ethers and compares it byte for byte with ethers' own encoding;
- checks every key and value against the LSP6 rules (array length/index, Permissions length, CompactBytesArray of AllowedCalls
  and AllowedERC725YDataKeys, also cross-decoded with erc725.js);
- compares the resulting state with an independently computed expectation (bit math, added/removed controllers, other keys);
- checks the array is still consistent;
- checks that SAFE scenarios only touch disposable addresses.

It prints a table and exits non-zero on any failure.

## Files

| File | Purpose |
|---|---|
| `index.html`, `style.css` | Mobile-first page. |
| `app.js` | Provider access, live state reading, rendering, sending, jump-to-ID. |
| `catalog.js` | The scenarios: IDs, texts, expected UI, builders, `verifySafe`. |
| `lsp6.js` | LSP6 constants (copied from the packages), key and CompactBytesArray encoders, hand-written ABI encoder, state model. |
| `serve.mjs` | Zero-dependency static server. |
| `check.mjs` | Node self-check. |
| `vendor/ethers.min.js` | Bundled ethers v6.13.5 (MIT). |
| `package.json` | `"type": "module"` plus the pinned dev dependencies that `check.mjs` compares against. The site itself needs none. |
