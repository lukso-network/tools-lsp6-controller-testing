// Page configuration (edit in a fork; no secrets belong here).
//
// WalletConnect (Reown) project ID used by the connect modal's
// "Wallet Connect to the UP! App" option (QR code on desktop, deep link on a
// phone). Precedence:
//   1. ?wcProjectId=<32 hex chars> in the page URL,
//   2. WALLETCONNECT_PROJECT_ID below,
//   3. @lukso/up-modal's own default project ID (shipped inside the package,
//      exported by vendor/up-modal.bundle.js).
// A Reown project only accepts connections from the domains on its allowlist
// (https://cloud.reown.com → project → Domain). If WalletConnect fails with an
// origin/allowlist error, create a project that allows the page's domain
// (e.g. lukso-network.github.io) and put its ID here.
export const WALLETCONNECT_PROJECT_ID = "";
