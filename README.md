# LSP6 controller transaction playground

**Live: <https://lukso-network.github.io/tools-lsp6-controller-testing/>**

A small, self-contained web dApp for testing Universal Profile wallets: the Universal Profile mobile app (in-app browser,
or WalletConnect from a desktop browser), the UP browser extension, or any wallet that injects an EIP-1193 provider. Each
button sends one LSP6 controller-related transaction (`eth_sendTransaction` from the connected Universal Profile to
itself), so the wallet shows its **transaction confirmation window**. Use it to screenshot and review every
confirmation screen, on LUKSO Testnet and on LUKSO Mainnet.

- **Requested permissions** (top of the page): a generic editor that sets any `AddressPermissions:Permissions:<address>`
  value for any controller address. See [Generic permission editor](#generic-permission-editor).
- 86 scenarios in 10 groups (A–I, K). See [SCENARIOS.md](./SCENARIOS.md) for the full list, the expected confirmation UI
  and the "app may not render this well" notes.
- **Connect** opens the official LUKSO connect modal ([`@lukso/up-modal`](https://www.npmjs.com/package/@lukso/up-modal)):
  UP browser extension, UP mobile app in-app browser, and WalletConnect to the UP mobile app (QR code on desktop, deep
  link on a phone). "Use injected provider" is the plain fallback (`window.lukso` / `window.ethereum`).
- **Network switch**: LUKSO Testnet (4201) / LUKSO Mainnet (42). It asks the wallet to switch
  (`wallet_switchEthereumChain`); if the wallet refuses, switch in the wallet itself.
- Made for the LUKSO Testnet test profile `0x7F88f355fbDAF681C7B8341DFFD02375ab5A0ed2` (chain 4201 / `0x1069`); on
  Mainnet any profile can be used. The page reads the controllers live (`getDataBatch` via `eth_call` through the
  connected provider) and computes every transaction from that state.
- No build step for the site and no CDN. ethers v6.13.5 is bundled in `vendor/ethers.min.js` (MIT, see
  `vendor/ethers-LICENSE.md`); the connect modal in `vendor/up-modal.bundle.js` (see [Vendor bundle](#vendor-bundle)).
- Originally built for the controller transaction screens of the Universal Profile mobile app
  ([universalprofile-mobile-app#1228](https://github.com/universal-everything/universalprofile-mobile-app/pull/1228) and earlier).

## Use it

Open <https://lukso-network.github.io/tools-lsp6-controller-testing/> in the wallet's in-app browser, or on a desktop
browser with the UP extension, or on a desktop browser and connect the UP mobile app with WalletConnect (Connect →
"Wallet Connect to the UP! App" → scan the QR code). Direct link to one scenario:
`https://lukso-network.github.io/tools-lsp6-controller-testing/?s=K01`.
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
4. Tap **Connect** (the connect modal shows "Login with your Universal Profile" inside the app) and approve the
   connection. The page shows the profile, the chain, the KeyManager (owner) and the live controller list with
   permissions, AllowedCalls and AllowedERC725YDataKeys decoded.
5. Pick a scenario (scroll, tap a group chip, or type an ID such as `c7` / `H05` in the jump box), tap **Send**, and take
   the screenshot of the confirmation window.
   - **SAFE TO SIGN** (green): only touches the disposable controllers. Signing it is harmless.
   - **REJECT ONLY** (red): touches an existing controller, profile data, ownership or (on Mainnet) value.
     **Reject it in the app.**
6. The card shows the last result for that scenario (tx hash, "Rejected in app", or the error). Results are kept in
   `localStorage`. "Raw keys / values / expected UI" shows exactly what is sent.

## Generic permission editor

"Requested permissions" at the top of the page tests the permission screens for **any** controller:

1. Type any address, or pick one from the live controller list (or press "Edit permissions ↑" on a controller).
2. **On chain** shows its current `AddressPermissions:Permissions:<address>` value (bytes32 hex and decoded names;
   malformed values are shown raw and flagged). The checkboxes start from it.
3. Change bits with the checkboxes (all 23 LSP6 bits, `ERC4337_PERMISSION` (bit 23) and an unnamed bit 30) or with a
   **preset applied to the on-chain value**: CALL → SUPER_CALL, SUPER_CALL → CALL, TRANSFERVALUE → SUPER_TRANSFERVALUE,
   SUPER_TRANSFERVALUE → TRANSFERVALUE, swap all four (CALL ↔ SUPER_CALL and TRANSFERVALUE ↔ SUPER_TRANSFERVALUE),
   drop CALL and SUPER_CALL, toggle ERC4337_PERMISSION only, toggle the unnamed bit 30, unchanged.
   **Requested** shows the value that will be written, live.
4. For an address that is not in `AddressPermissions[]`, tick **add as new controller** to also append it
   (`setDataBatch`: array length, new index, permissions).
5. **Send setData request**. The editor is **REJECT ONLY / for screen testing**: look at the confirmation screen, then
   reject it. Only disposable-1/-2 (addresses nobody holds a key for) are SAFE TO SIGN. At send time the page re-reads
   the chain, rebuilds the request (a stale array length would overwrite another controller's slot) and refuses to send
   if it changed; it decodes the calldata with ethers and compares it with the intended writes first.

### Safety rails

- Sending is disabled unless the wallet is on LUKSO Testnet **and** the connected profile is the test profile, or on
  LUKSO Mainnet (any profile; there is no fixed test profile there). Add `?anyProfile=1` to allow another profile on
  Testnet, or another chain (a warning stays visible).
- On **LUKSO Mainnet** a red "MAINNET — real funds/permissions" banner stays at the top. SAFE TO SIGN still only applies
  to the disposable controllers; everything else is REJECT ONLY. K01/K03 (value transfers) are SAFE only on LUKSO
  Testnet; on Mainnet (and any other chain) they are REJECT ONLY.
  Nothing is ever sent automatically: every request needs a button press here and a confirmation in the wallet.
- "Existing controller" scenarios target the controller chosen in the dropdown under the controller list. The default is
  index 0, never index 1 (index 1 is probably this device's own controller; only H04/H05 target it on purpose).
- At send time the page re-reads the chain id and the state and rebuilds the transaction. If a scenario that was shown
  as SAFE is now REJECT ONLY, the page does not send it.
- A scenario is shown as SAFE only if the page's own check confirms that it writes nothing but LSP6 keys of the
  disposable controllers and keeps every other controller unchanged (batches: only tiny Testnet transfers, never on
  Mainnet).
- Before sending, the page decodes the calldata with ethers and compares it with the intended writes.

### Parameters

| Parameter | Effect |
|---|---|
| `?s=<ID>` | Scroll to and highlight a scenario, e.g. `?s=B03`. |
| `?anyProfile=1` | On Testnet, allow a profile other than the test profile; also allow chains other than 4201/42. |
| `?lsp7=<address>` | The LSP7 token K01 sends 1 unit of (default: the profile's first `LSP5ReceivedAssets[]` entry). |
| `?lsp7Amount=<raw units>` | How many units K01 sends (default 1). |
| `?wcProjectId=<32 hex>` | WalletConnect (Reown) project ID for this page load (see below). |

### WalletConnect project ID

WalletConnect needs a Reown project ID. The page uses, in this order: `?wcProjectId=`, `WALLETCONNECT_PROJECT_ID` in
[`config.js`](./config.js) (empty in this repo), then `@lukso/up-modal`'s own default project ID (shipped inside the
package; `scripts/build-vendor.mjs` reads it from the installed package). A Reown project only accepts connections
from the domains on its allowlist. If "Wallet Connect to the UP! App" fails on the live page with an origin/allowlist
error, create a project at <https://cloud.reown.com> that allows `lukso-network.github.io` and put its ID in `config.js`
(a project ID is public, not a secret). The UP extension and the UP app in-app browser do not use WalletConnect.

## Security model

- The page holds **no keys and no secrets**. Every transaction is created by the page and signed (or rejected) in your
  own wallet; the wallet must confirm each one. The page only calls the connected provider (`eth_requestAccounts` /
  `eth_accounts`, `eth_chainId`, `eth_call`, `eth_sendTransaction`, `wallet_switchEthereumChain`).
- **LUKSO Mainnet is possible** (to test the Mainnet screens), with the red banner, the same SAFE/REJECT classification
  (SAFE only for keyless disposable controllers) and K01/K03 as REJECT ONLY. Reject everything that is not SAFE TO SIGN.
- The addresses in the code are public addresses: the Testnet test profile, its controllers, and "disposable" controller
  addresses that nobody holds a key for. K01/K03 send tiny Testnet amounts to a fixed address.
- Network: no analytics, no CDN. Page load contacts only the page's own origin. Opening the connect modal on a desktop
  does too; on a phone the modal prepares a WalletConnect pairing as soon as it opens, so it already contacts
  WalletConnect's relay and Verify service (below). A saved WalletConnect session reconnects to the relay on load.
  The wallet does the rest:
  - UP extension / UP app in-app browser / injected wallet: every request goes to the wallet's injected provider.
  - WalletConnect: the page talks to WalletConnect's relay (`wss://relay.walletconnect.org`) and its Verify service
    (`verify.walletconnect.org`). Reads (`eth_call`, `eth_chainId`) over a WalletConnect session go to the chain's
    public RPC (`rpc.testnet.lukso.network` / `rpc.mainnet.lukso.network`, set by viem's chain definitions); signing
    goes to the phone. WalletConnect telemetry is turned off (`telemetryEnabled: false`), and the modal's "other
    wallets" list (which would fetch a wallet directory) is turned off.
- Results and the connection state are stored only in your browser's `localStorage`. On-chain values are rendered as
  text (no `innerHTML`).
- Forks are welcome for testing other wallets; change `TEST_PROFILE` in `lsp6.js` to your own Testnet profile.

## Self-check

```sh
npm install
npm run check
```

After `npm install` this needs no network. It checks the constants copied into `lsp6.js` against `@lukso/lsp6-contracts`,
`@lukso/lsp-smart-contracts`, `@erc725/erc725.js` (incl. `ERC4337_PERMISSION`) and ethers. Then it builds every scenario
against five mocked profile states (the test profile's two real controllers, plus states with the disposable
controllers present). For each build it:

- ABI-decodes the calldata with ethers and compares it byte for byte with ethers' own encoding;
- checks every key and value against the LSP6 rules (array length/index, Permissions length, CompactBytesArray of AllowedCalls
  and AllowedERC725YDataKeys, also cross-decoded with erc725.js);
- compares the resulting state with an independently computed expectation (bit math, added/removed controllers, other keys);
- checks the array is still consistent;
- checks that SAFE scenarios only touch disposable addresses.

It also checks the generic permission editor (every preset on ten values against erc725.js's own permission
encoder/decoder, the 25 checkboxes, value parsing, and the `setData` / add-as-new-controller `setDataBatch` requests
decoded with ethers) and the Mainnet rules (K01/K03 REJECT ONLY, every other scenario classified as on Testnet).
It prints a table and exits non-zero on any failure.

## Vendor bundle

`vendor/up-modal.bundle.js` is `@lukso/up-modal` (`setupConnectModal` from its `connect-modal` export) plus the
`@wagmi/core` / `@wagmi/connectors` / viem pieces `app.js` uses, built with esbuild into one ES module and committed
(the site has no build step). Rebuild it after changing the pinned versions in `package.json`:

```sh
npm install
npm run build:vendor
```

[`scripts/build-vendor.mjs`](./scripts/build-vendor.mjs) bundles [`scripts/up-modal-entry.mjs`](./scripts/up-modal-entry.mjs),
replaces wallet SDKs the page never loads (MetaMask SDK, Coinbase, Base Account, Porto, Safe, and Reown AppKit,
WalletConnect's own QR modal) with stubs, and writes the license texts of every bundled package to
`vendor/up-modal.bundle.LICENSES.md`. `app.js` builds the wagmi config itself, the same way up-modal's
`setupLuksoConnector` does, because `setupLuksoConnector` imports all of viem and every connector dynamically (about
6 MB instead of about 2.4 MB). The bundle is loaded lazily, so the page renders before it arrives; if it fails to load,
Connect falls back to the injected provider.

## Files

| File | Purpose |
|---|---|
| `index.html`, `style.css` | Mobile-first page. |
| `app.js` | Connect modal / injected provider, network switch, live state reading, rendering, sending, editor UI, jump-to-ID. |
| `editor.js` | Generic permission editor: bits, presets, value parsing, request builder (pure, tested by `check.mjs`). |
| `catalog.js` | The scenarios: IDs, texts, expected UI, builders, `verifySafe`. |
| `lsp6.js` | LSP6 constants (copied from the packages), key and CompactBytesArray encoders, hand-written ABI encoder, state model. |
| `config.js` | Optional WalletConnect project ID. |
| `serve.mjs` | Zero-dependency static server. |
| `check.mjs` | Node self-check. |
| `vendor/ethers.min.js` | Bundled ethers v6.13.5 (MIT). |
| `vendor/up-modal.bundle.js` | Bundled connect modal (`npm run build:vendor`); licenses in `vendor/up-modal.bundle.LICENSES.md`. |
| `scripts/` | `build-vendor.mjs` and its entry `up-modal-entry.mjs`. |
| `package.json` | `"type": "module"`, the pinned dev dependencies `check.mjs` compares against and the bundle is built from. The site itself needs none. |
