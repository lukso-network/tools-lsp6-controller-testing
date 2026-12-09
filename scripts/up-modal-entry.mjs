// Entry point for vendor/up-modal.bundle.js (built by scripts/build-vendor.mjs).
//
// Re-exports only what app.js uses:
// - setupConnectModal from @lukso/up-modal's public "connect-modal" export: it
//   registers the <connect-modal> element (UP browser extension, UP mobile app
//   in-app browser, WalletConnect to the UP mobile app) for a wagmi config;
// - the @wagmi/core functions to build that config and to read, watch,
//   reconnect, disconnect and switch the connection;
// - the walletConnect connector, viem's http transport and the two LUKSO chains.
//
// app.js builds the wagmi config itself (the same as up-modal's
// setupLuksoConnector does) because setupLuksoConnector imports all of viem
// and every wagmi connector dynamically, which cannot be tree-shaken.
export { setupConnectModal } from "@lukso/up-modal/connect-modal";
export { createConfig, createStorage, injected, getConnection, watchConnection, reconnect, disconnect, switchChain } from "@wagmi/core";
export { walletConnect } from "@wagmi/connectors";
export { http } from "viem";
export { lukso, luksoTestnet } from "viem/chains";

/* global __UP_MODAL_DEFAULT_WC_PROJECT_ID__ */
/** up-modal's default WalletConnect project ID, read from the package at build time (see build-vendor.mjs). */
export const UP_MODAL_DEFAULT_WC_PROJECT_ID = __UP_MODAL_DEFAULT_WC_PROJECT_ID__;
