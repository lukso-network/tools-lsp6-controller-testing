// Page logic: connects a wallet (the @lukso/up-modal connect modal: UP browser
// extension, UP mobile app in-app browser or WalletConnect; plain fallback: the
// injected window.lukso / window.ethereum), reads the live LSP6 state of the
// connected Universal Profile, builds every scenario (and the generic
// permission editor's request) from it and sends the chosen one with
// eth_sendTransaction through the connected provider, so the wallet shows its
// transaction confirmation window.

import * as ethersModule from "./vendor/ethers.min.js";
import * as L from "./lsp6.js";
import * as E from "./editor.js";
import { SAFE, REJECT, SAFETY_LABEL, SECTIONS, SCENARIOS, scenarioById, makeContext, buildScenario, extraKeysToRead } from "./catalog.js";
import { WALLETCONNECT_PROJECT_ID } from "./config.js";

const ethers = ethersModule.ethers ?? ethersModule;

const params = new URLSearchParams(location.search);
const ANY_PROFILE = params.get("anyProfile") === "1";
// K01's LSP7 token and amount (raw units); default: the profile's first LSP5ReceivedAssets entry, 1 unit.
const LSP7_OPTIONS = { lsp7Token: params.get("lsp7"), lsp7Amount: params.get("lsp7Amount") };
const STORAGE_PREFIX = "controller-tx-demo:result:";

const UP_ABI = [
  "function getDataBatch(bytes32[] dataKeys) view returns (bytes[])",
  "function owner() view returns (address)",
  "function setData(bytes32 dataKey, bytes dataValue)",
  "function setDataBatch(bytes32[] dataKeys, bytes[] dataValues)",
  "function transferOwnership(address newOwner)",
  "function renounceOwnership()",
  "function execute(uint256 operationType, address target, uint256 value, bytes data)",
  "function executeBatch(uint256[] operationsType, address[] targets, uint256[] values, bytes[] datas)",
  "function batchCalls(bytes[] data)",
];
const upInterface = new ethers.Interface(UP_ABI);

/** The provider the page finds in window (UP extension, UP app in-app browser, other wallets). */
const INJECTED = window.lukso ?? window.ethereum ?? null;

const state = {
  /** The EIP-1193 provider every request goes through: the modal connection's provider or INJECTED. */
  provider: INJECTED,
  /** "modal" (connected through up-modal / wagmi) or "injected" (plain fallback). */
  providerKind: INJECTED ? "injected" : null,
  providerLabel: null,
  account: null,
  chainId: null,
  owner: null,
  ctx: null,
  targetAddress: null,
  guard: { blocked: true, reasons: [], overridden: false, mainnet: false },
  selfTestFailed: false,
  readError: null,
  connectError: null,
  networkMsg: null,
  modal: { status: "loading" },
  refreshSeq: 0,
  built: new Map(),
  pending: new Set(),
};

/** Generic permission editor state. `bits` is the requested value; untouched, it follows the on-chain value. */
const editor = {
  address: "",
  bits: 0n,
  touched: false,
  preset: null,
  addAsController: false,
  pending: false,
  reading: false,
  readError: null,
  result: null,
};

// ---------------------------------------------------------------------------
// Tiny DOM helper (textContent only: chain data is never parsed as HTML)
// ---------------------------------------------------------------------------

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c === undefined || c === null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
const $ = sel => document.querySelector(sel);
const checksum = a => {
  try {
    return ethers.getAddress(a);
  } catch {
    return a;
  }
};

// ---------------------------------------------------------------------------
// Self-test of the copied constants against ethers (keccak-derived values)
// ---------------------------------------------------------------------------

function selfTest() {
  const problems = [];
  for (const [name, { seed, address }] of Object.entries(L.DEMO_ADDRESSES)) {
    const derived = "0x" + ethers.keccak256(ethers.toUtf8Bytes(seed)).slice(-40);
    if (derived !== address) problems.push(`${name} address mismatch`);
  }
  for (const [sig, sel] of Object.entries(L.SELECTORS)) {
    if (ethers.id(sig).slice(0, 10) !== sel) problems.push(`selector ${sig} mismatch`);
  }
  if (ethers.keccak256(ethers.toUtf8Bytes("AddressPermissions[]")) !== L.ARRAY_LENGTH_KEY) problems.push("AddressPermissions[] key mismatch");
  return problems;
}

// ---------------------------------------------------------------------------
// Provider access
// ---------------------------------------------------------------------------

async function rpc(method, rpcParams = []) {
  if (!state.provider) throw new Error("No wallet provider: press Connect (or open this page in the Universal Profile app browser).");
  return state.provider.request({ method, params: rpcParams });
}

async function ethCall(data) {
  return rpc("eth_call", [{ to: state.account, data }, "latest"]);
}

async function getDataBatch(keys) {
  if (keys.length === 0) return [];
  const data = upInterface.encodeFunctionData("getDataBatch", [keys]);
  const ret = await ethCall(data);
  const [values] = upInterface.decodeFunctionResult("getDataBatch", ret);
  return values.map(v => L.lc(v));
}

/** Reads every key the scenarios (and the editor's address) need into a lowercase key -> value map. */
async function readState(extraAddresses = []) {
  const kv = {};
  const put = (keys, values) => keys.forEach((k, i) => (kv[L.lc(k)] = values[i] ?? "0x"));
  const [lengthRaw] = await getDataBatch([L.ARRAY_LENGTH_KEY]);
  put([L.ARRAY_LENGTH_KEY], [lengthRaw]);
  let length = 0;
  if (lengthRaw && lengthRaw !== "0x") length = Number(BigInt(lengthRaw));
  if (length > 64) throw new Error(`AddressPermissions[] length is ${length}; refusing to read more than 64 entries.`);
  const indexKeys = Array.from({ length }, (_, i) => L.arrayIndexKey(i));
  const addresses = await getDataBatch(indexKeys);
  put(indexKeys, addresses);
  const controllerAddresses = [...new Set([...addresses.filter(a => L.byteLength(a) === 20), ...L.DISPOSABLES, ...extraAddresses.map(L.lc)])];
  const keys = controllerAddresses.flatMap(a => [L.permissionsKey(a), L.allowedCallsKey(a), L.allowedDataKey(a)]).concat(extraKeysToRead());
  put(keys, await getDataBatch(keys));
  return kv;
}

// ---------------------------------------------------------------------------
// Provider selection
// ---------------------------------------------------------------------------

const injectedLabel = () => (window.lukso ? (window.lukso.isInAppBrowser ? "UP app in-app browser (window.lukso)" : "window.lukso") : window.ethereum ? "window.ethereum" : null);

/** Makes `p` the provider every request goes through. */
function useProvider(p, kind, label) {
  state.provider = p ?? null;
  state.providerKind = p ? kind : null;
  state.providerLabel = p ? label : null;
}

// ---------------------------------------------------------------------------
// Connect modal (@lukso/up-modal, bundled in vendor/up-modal.bundle.js)
// ---------------------------------------------------------------------------

const PROJECT_ID_RE = /^[0-9a-f]{32}$/i;

/** WalletConnect project ID: ?wcProjectId= → config.js → up-modal's default. */
function walletConnectProjectId(packageDefault) {
  const fromUrl = params.get("wcProjectId");
  if (fromUrl && PROJECT_ID_RE.test(fromUrl)) return { id: fromUrl, source: "?wcProjectId" };
  if (PROJECT_ID_RE.test(WALLETCONNECT_PROJECT_ID ?? "")) return { id: WALLETCONNECT_PROJECT_ID, source: "config.js" };
  return { id: packageDefault, source: "@lukso/up-modal default" };
}

/** localStorage that never throws (private mode, blocked storage). */
const safeStorage = {
  getItem: k => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      // storage unavailable
    }
  },
  removeItem: k => {
    try {
      localStorage.removeItem(k);
    } catch {
      // storage unavailable
    }
  },
};

/**
 * Loads the bundled connect modal and builds the same wagmi config
 * @lukso/up-modal's setupLuksoConnector would (WalletConnect + EIP-6963
 * injected wallets), with LUKSO Testnet and Mainnet. The page keeps working
 * with the plain injected provider if this fails.
 */
async function loadModal() {
  try {
    const M = await import("./vendor/up-modal.bundle.js");
    const wc = walletConnectProjectId(M.UP_MODAL_DEFAULT_WC_PROJECT_ID);
    const config = M.createConfig({
      chains: [M.luksoTestnet, M.lukso],
      connectors: [
        M.walletConnect({
          projectId: wc.id,
          showQrModal: false, // up-modal shows its own QR code
          telemetryEnabled: false,
          metadata: {
            name: "LSP6 controller tx playground",
            description: "Test dApp for Universal Profile controller/permission confirmation screens",
            url: location.origin,
            icons: [],
          },
        }),
        M.injected(),
      ],
      multiInjectedProviderDiscovery: true, // EIP-6963: UP extension, UP app in-app browser
      storage: M.createStorage({ key: "lsp6-playground-wagmi", storage: safeStorage }),
      transports: { [M.luksoTestnet.id]: M.http(), [M.lukso.id]: M.http() },
    });
    M.setupConnectModal({
      wagmiConfig: config,
      chainId: L.networkOf(state.chainId)?.decimal ?? 4201,
      // Connect on whatever chain the wallet is on; the network switch changes it.
      skipChainSwitch: true,
      // UP options only. The EOA wallet list would also fetch a wallet directory.
      connectors: { eoa: false },
    });
    const el = document.createElement("connect-modal");
    el.theme = "light";
    el.addEventListener("on-error", e => {
      state.connectError = `Connect failed: ${errorText(e.detail?.error ?? e.detail)}`;
      renderStatus();
    });
    document.body.append(el);
    state.modal = { status: "ready", lib: M, config, el, wc };
    M.watchConnection(config, { onChange: c => onWagmiConnection(c) });
    renderConnect();
    // Restore an earlier session (extension or WalletConnect) silently.
    await M.reconnect(config).catch(() => {});
    await onWagmiConnection(M.getConnection(config));
  } catch (e) {
    state.modal = { status: "failed", error: errorText(e) };
    console.warn("Connect modal unavailable, using the injected provider:", e);
  }
  renderConnect();
}

async function onWagmiConnection(c) {
  if (c?.status === "connected" && c.connector) {
    let p;
    try {
      p = await c.connector.getProvider();
    } catch (e) {
      state.connectError = `Could not get the wallet provider: ${errorText(e)}`;
      renderStatus();
      return;
    }
    const account = c.address ? L.lc(c.address) : null;
    const chainId = c.chainId ? `0x${c.chainId.toString(16)}` : null;
    if (state.provider === p && state.providerKind === "modal" && state.account === account && state.chainId === chainId) return;
    useProvider(p, "modal", c.connector.name ?? c.connector.id);
    state.account = account;
    state.chainId = chainId;
    state.connectError = null;
    renderConnect();
    await refresh();
  } else if (c?.status === "disconnected" && state.providerKind === "modal") {
    useProvider(INJECTED, "injected", injectedLabel());
    state.account = null;
    state.chainId = null;
    renderConnect();
    await refresh();
  }
}

function openModal() {
  state.connectError = null;
  state.modal.el.initialView = "up_connection";
  state.modal.el.open = true;
}

/** Plain fallback: eth_requestAccounts (or eth_accounts when silent) on the injected provider. */
async function connectInjected(interactive) {
  state.connectError = null;
  if (interactive && state.providerKind === "modal" && state.modal.lib) {
    await state.modal.lib.disconnect(state.modal.config).catch(() => {});
  }
  useProvider(INJECTED, "injected", injectedLabel());
  try {
    const accounts = await rpc(interactive ? "eth_requestAccounts" : "eth_accounts");
    state.account = accounts?.[0] ? L.lc(accounts[0]) : null;
    state.chainId = await rpc("eth_chainId");
    if (interactive && !state.account) state.connectError = "The wallet returned no account (is a profile selected and allowed to connect?).";
  } catch (e) {
    if (interactive) state.connectError = `Connect failed: ${errorText(e)}`;
  }
  renderConnect();
  await refresh();
}

async function onConnectClick() {
  if (state.modal.status === "ready") return openModal();
  if (state.modal.status === "loading") {
    state.connectError = "The connect modal is still loading; using the injected provider.";
  }
  return connectInjected(true);
}

async function onDisconnectClick() {
  if (state.modal.lib) await state.modal.lib.disconnect(state.modal.config).catch(() => {});
  if (state.providerKind !== "modal") {
    state.account = null;
    state.chainId = null;
    await refresh();
  }
}

function renderConnect() {
  const connected = !!state.account;
  $("#connect").textContent = connected ? "Change connection" : "Connect";
  $("#connect-injected").hidden = !INJECTED;
  $("#disconnect").hidden = !(connected && state.providerKind === "modal");
  const msg = $("#connect-msg");
  const m = state.modal;
  msg.textContent =
    m.status === "ready" ? `Connect opens the LUKSO connect modal: UP browser extension, UP app in-app browser, WalletConnect to the UP app (project ID: ${m.wc.source}).`
    : m.status === "failed" ? `Connect modal unavailable (${m.error}); Connect uses the injected provider.`
    : "Loading the connect modal…";
}

// ---------------------------------------------------------------------------
// Network switch
// ---------------------------------------------------------------------------

async function switchNetwork(chainHex) {
  const net = L.networkOf(chainHex);
  if (!state.provider || !state.account) {
    state.networkMsg = { cls: "warn", text: `Connect first, then switch to ${net.name}.` };
    return renderNetwork();
  }
  if (L.lc(state.chainId ?? "") === chainHex) {
    state.networkMsg = { cls: "muted", text: `Already on ${net.name}.` };
    return renderNetwork();
  }
  state.networkMsg = { cls: "muted", text: `Asking the wallet to switch to ${net.name}…` };
  renderNetwork();
  try {
    if (state.providerKind === "modal") await state.modal.lib.switchChain(state.modal.config, { chainId: net.decimal });
    else await rpc("wallet_switchEthereumChain", [{ chainId: chainHex }]);
    state.networkMsg = null;
  } catch (e) {
    state.networkMsg = { cls: "bad", text: `The wallet did not switch (${errorText(e)}). Switch to ${net.name} in the wallet itself, then press “Re-read state”.` };
  }
  await refresh();
}

function renderNetwork() {
  const current = L.lc(state.chainId ?? "");
  for (const net of L.NETWORKS) {
    const btn = document.querySelector(`.network-switch button[data-chain="${net.chainId}"]`);
    if (!btn) continue;
    const active = current === net.chainId;
    btn.className = active ? (net.chainId === L.MAINNET_CHAIN_ID ? "active active-mainnet" : "active") : "";
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  }
  const box = $("#network-msg");
  box.className = `small ${state.networkMsg?.cls ?? ""}`;
  box.textContent = state.networkMsg?.text ?? "";
  $("#mainnet-banner").hidden = !L.isMainnet(state.chainId);
  document.body.classList.toggle("is-mainnet", L.isMainnet(state.chainId));
}

// ---------------------------------------------------------------------------
// Guard / refresh
// ---------------------------------------------------------------------------

/**
 * When may the page send? Testnet: only the test profile (unless
 * ?anyProfile=1). Mainnet: any profile (no fixed test profile there), with the
 * red banner. Other chains: only with ?anyProfile=1.
 */
function guardFor(account, chainId) {
  const hard = [];
  const soft = [];
  const chain = chainId ? L.lc(chainId) : null;
  if (state.selfTestFailed) hard.push("The self-test failed.");
  if (!state.provider) hard.push("No wallet provider.");
  if (!account) hard.push("Not connected.");
  else if (!chain) hard.push("The wallet did not report its chain.");
  if (account && chain === L.TESTNET_CHAIN_ID && !L.sameAddress(account, L.TEST_PROFILE.address)) {
    soft.push(`Connected profile is ${checksum(account)}, expected the test profile ${checksum(L.TEST_PROFILE.address)}.`);
  }
  if (account && chain && !L.networkOf(chain)) soft.push(`Chain is ${chain} (${parseInt(chain, 16)}), expected LUKSO Testnet (4201) or LUKSO Mainnet (42).`);
  return {
    blocked: hard.length > 0 || (soft.length > 0 && !ANY_PROFILE),
    reasons: [...hard, ...soft],
    overridden: hard.length === 0 && soft.length > 0 && ANY_PROFILE,
    mainnet: L.isMainnet(chain),
  };
}

/** Reads chain, LSP6 state and owner from the current provider. Pure read: returns what it found. */
async function readContext() {
  const account = state.account;
  let chainId = state.chainId;
  if (!account || !state.provider) return { account, chainId, ctx: null, owner: null, readError: null };
  try {
    chainId = await rpc("eth_chainId");
  } catch {
    // keep the last known chain
  }
  let ctx = null;
  let owner = null;
  let readError = null;
  try {
    const kv = await readState(L.isAddress(editor.address) ? [editor.address] : []);
    ctx = makeContext({ upAddress: account, chainId, kv, targetAddress: state.targetAddress, ...LSP7_OPTIONS });
  } catch (e) {
    readError = `Could not read the profile's LSP6 state: ${errorText(e)}`;
  }
  try {
    const ret = await ethCall(upInterface.encodeFunctionData("owner", []));
    [owner] = upInterface.decodeFunctionResult("owner", ret);
  } catch {
    owner = null;
  }
  return { account, chainId, ctx, owner, readError };
}

/** Re-reads everything and re-renders. Returns the fresh read (also when a newer refresh superseded it). */
async function refresh() {
  const seq = ++state.refreshSeq;
  const r = await readContext();
  if (seq !== state.refreshSeq || r.account !== state.account) return r;
  state.chainId = r.chainId;
  state.ctx = r.ctx;
  state.targetAddress = r.ctx?.target?.address ?? state.targetAddress;
  state.owner = r.owner;
  state.readError = r.readError;
  state.guard = guardFor(state.account, state.chainId);
  renderAll();
  return r;
}

function renderAll() {
  renderStatus();
  renderNetwork();
  renderConnect();
  renderControllers();
  renderEditorPick();
  renderEditor();
  rebuildAll();
}

// ---------------------------------------------------------------------------
// Rendering: status + controllers
// ---------------------------------------------------------------------------

function renderStatus() {
  const box = $("#status");
  box.replaceChildren();
  const chain = state.chainId ? L.lc(state.chainId) : null;
  const net = L.networkOf(chain);
  const mainnet = L.isMainnet(chain);
  const badge = mainnet ? h("span", { class: "net net-bad" }, "LUKSO MAINNET — real funds")
    : net ? h("span", { class: "net net-ok" }, net.name)
    : chain ? h("span", { class: "net net-warn" }, "Unknown network") : h("span", { class: "net" }, "—");
  const g = state.guard;
  // append() would print "null" for skipped rows, so filter them out.
  const rows = [
    h("div", { class: "kv" }, h("span", {}, "Profile"), h("code", {}, state.account ? checksum(state.account) : "not connected")),
    h("div", { class: "kv" }, h("span", {}, "Chain"), h("code", {}, chain ? `${chain} (${parseInt(chain, 16)})` : "—"), badge),
    state.account && state.providerLabel ? h("div", { class: "kv" }, h("span", {}, "Via"), h("span", {}, `${state.providerKind === "modal" ? "connect modal: " : "injected: "}${state.providerLabel}`)) : null,
    state.owner ? h("div", { class: "kv" }, h("span", {}, "Owner (KeyManager)"), h("code", {}, checksum(state.owner)),
      chain === L.TESTNET_CHAIN_ID && L.sameAddress(state.account, L.TEST_PROFILE.address)
        ? (L.sameAddress(state.owner, L.TEST_PROFILE.keyManager) ? h("span", { class: "net net-ok" }, "expected") : h("span", { class: "net net-warn" }, "not the test KM"))
        : null) : null,
  ];
  box.append(...rows.filter(Boolean));
  if (!state.provider && state.modal.status !== "ready") {
    box.append(h("div", { class: "banner banner-bad" }, "No wallet found. Press Connect (UP browser extension or WalletConnect), or open this page in the Universal Profile app's in-app browser."));
  }
  if (mainnet && state.account) {
    box.append(h("div", { class: "banner banner-bad" },
      h("strong", {}, "LUKSO MAINNET. "),
      "This is a real profile with real funds and permissions. Only SAFE TO SIGN requests (disposable controllers) may be signed; reject everything else. K01/K03 are REJECT ONLY here. The wallet still asks before anything is sent."));
  }
  if (g.reasons.length && state.account) {
    box.append(h("div", { class: `banner ${g.blocked ? "banner-bad" : "banner-warn"}` },
      h("strong", {}, g.blocked ? "Sending is disabled. " : "Override active (?anyProfile=1). "),
      g.reasons.join(" "),
      g.blocked && !state.selfTestFailed ? " Add ?anyProfile=1 to the URL to override." : ""));
  }
  if (state.connectError) box.append(h("div", { class: "banner banner-bad" }, state.connectError));
  if (state.readError) box.append(h("div", { class: "banner banner-bad" }, state.readError));
}

function permissionChips(bits) {
  const d = E.describeBits(bits);
  return h("div", { class: "chips" },
    d.names.length || d.unnamed.length ? null : h("span", { class: "muted" }, "no permissions"),
    d.names.map(n => h("span", { class: n.startsWith("SUPER_") ? "chip chip-super" : "chip" }, n)),
    d.unnamed.map(b => h("span", { class: "chip chip-bad" }, `unnamed ${b}`)));
}

function allowedCallsView(raw) {
  if (raw === "0x") return h("div", { class: "muted" }, "AllowedCalls: none");
  const d = L.decodeAllowedCalls(raw);
  if (d.error) return h("div", { class: "bad" }, `AllowedCalls: undecodable (${d.error}) `, h("code", {}, raw));
  return h("div", {}, h("div", { class: "muted" }, `AllowedCalls (${d.entries.length}):`), h("ul", { class: "list" }, d.entries.map(e => h("li", {}, L.describeAllowedCall(e)))));
}

function allowedDataView(raw) {
  if (raw === "0x") return h("div", { class: "muted" }, "AllowedERC725YDataKeys: none");
  const d = L.decodeAllowedDataKeys(raw);
  if (d.error) return h("div", { class: "bad" }, `AllowedERC725YDataKeys: undecodable (${d.error}) `, h("code", {}, raw));
  return h("div", {}, h("div", { class: "muted" }, `AllowedERC725YDataKeys (${d.keys.length}):`),
    h("ul", { class: "list" }, d.keys.map(k => h("li", {}, L.knownKeyName(k) ? `${L.knownKeyName(k)} ` : "", h("code", {}, k)))));
}

function renderControllers() {
  const box = $("#controllers");
  box.replaceChildren();
  const ctx = state.ctx;
  if (!ctx) {
    box.append(h("p", { class: "muted" }, "Connect to read the controllers."));
    return;
  }
  box.append(h("p", { class: "muted" }, `AddressPermissions[] length: ${ctx.array.length}`, ctx.array.errors.length ? ` — ${ctx.array.errors.join("; ")}` : ""));
  for (const c of ctx.controllers) {
    const tags = [];
    if (c.address === L.DISPOSABLE_1) tags.push("disposable-1");
    if (c.address === L.DISPOSABLE_2) tags.push("disposable-2");
    if (c.index === 1) tags.push("index 1 — probably this device's controller");
    if (!c.listed) tags.push("NOT listed in AddressPermissions[]");
    if (ctx.target && c.address === ctx.target.address) tags.push("target");
    box.append(h("div", { class: "controller" },
      h("div", { class: "controller-head" },
        h("span", { class: "idx" }, c.index === null ? "unlisted" : `#${c.index}`),
        h("code", { class: "addr" }, c.address ? checksum(c.address) : `broken entry ${c.raw}`),
        tags.map(t => h("span", { class: t === "target" ? "tag tag-target" : "tag" }, t)),
        c.address ? h("button", { class: "mini", onclick: () => pickEditorAddress(c.address) }, "Edit permissions ↑") : null),
      c.address ? [permissionChips(c.permissions), allowedCallsView(c.allowedCallsRaw), allowedDataView(c.allowedDataRaw)] : null));
  }
  for (const d of [ctx.d1, ctx.d2]) {
    if (!d.exists) box.append(h("p", { class: "muted" }, `${d.address === L.DISPOSABLE_1 ? "disposable-1" : "disposable-2"} ${checksum(d.address)}: not a controller.`));
  }
  // Target picker (existing, non-disposable controllers only).
  const select = h("select", { id: "target", onchange: e => { state.targetAddress = e.target.value || null; refreshFromCache(); } },
    h("option", { value: "" }, "— none —"),
    ctx.existing.map(c => h("option", { value: c.address, selected: ctx.target && c.address === ctx.target.address ? "selected" : null },
      `#${c.index} ${checksum(c.address)}${c.index === 1 ? " (probably this device)" : ""}`)));
  box.append(h("label", { class: "target-picker" }, h("span", {}, "Target for “existing controller” scenarios (C, D, B03/B04, H…): "), select));
}

/** Rebuilds the context with a new target without re-reading the chain. */
function refreshFromCache() {
  if (!state.ctx) return;
  state.ctx = makeContext({ upAddress: state.account, chainId: state.chainId, kv: state.ctx.kv, targetAddress: state.targetAddress, ...LSP7_OPTIONS });
  renderControllers();
  rebuildAll();
}

// ---------------------------------------------------------------------------
// Rendering: scenario cards
// ---------------------------------------------------------------------------

const KIND_LABEL = { [SAFE]: "SAFE TO SIGN", [REJECT]: "REJECT ONLY", DYNAMIC: "SAFE if disposable-1 exists, else REJECT ONLY" };

function renderSkeleton() {
  const root = $("#scenarios");
  root.replaceChildren();
  const nav = $("#section-nav");
  nav.replaceChildren();
  for (const sec of SECTIONS) {
    const items = SCENARIOS.filter(s => s.section === sec.id);
    if (sec === SECTIONS[0]) nav.append(h("a", { href: "#editor" }, "Permissions editor"));
    nav.append(h("a", { href: `#section-${sec.id}` }, `${sec.id} (${items.length})`));
    root.append(h("section", { id: `section-${sec.id}`, class: "section" },
      h("h2", {}, `${sec.id} · ${sec.title}`),
      h("p", { class: "muted" }, sec.blurb),
      items.map(s => h("article", { class: "card", id: `sc-${s.id}`, "data-id": s.id }))));
  }
}

function rebuildAll() {
  state.built.clear();
  for (const s of SCENARIOS) {
    if (state.ctx) state.built.set(s.id, buildScenario(s, state.ctx));
    renderCard(s);
  }
}

function errorText(e) {
  if (!e) return "unknown error";
  const code = e.code ?? e.error?.code;
  const msg = e.message ?? e.error?.message ?? String(e);
  return code !== undefined ? `${code}: ${msg}` : msg;
}

function loadResult(id) {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_PREFIX + id) ?? "null");
  } catch {
    return null;
  }
}
function saveResult(id, result) {
  try {
    localStorage.setItem(STORAGE_PREFIX + id, JSON.stringify(result));
  } catch {
    // storage unavailable: result stays on screen only
  }
}

function resultView(id) {
  const r = loadResult(id);
  if (!r) return h("div", { class: "result muted" }, "No result yet.");
  const cls = r.kind === "hash" ? "ok" : r.kind === "rejected" ? "warn" : "bad";
  return h("div", { class: `result ${cls}` },
    h("span", {}, r.kind === "hash" ? "Sent: " : r.kind === "rejected" ? "Rejected in app: " : "Error: "),
    h("code", {}, r.text), h("span", { class: "muted" }, ` (${new Date(r.at).toLocaleTimeString()})`));
}

function rawView(s, b) {
  const rows = [];
  if (b?.available) {
    rows.push(h("div", {}, h("strong", {}, "Call: "), h("code", {}, b.call === "transferOwnership" ? `transferOwnership(${checksum(b.newOwner)})` : b.call)));
    const batchItems = b.calls?.map(c => c.label) ?? b.entries?.map(e => (e.kind === "execute" ? `execute: ${e.call.label}` : e.kind === "setData" ? `setData: ${e.writes[0].label}` : `setDataBatch: ${e.writes.length} write(s), listed below`));
    if (batchItems) rows.push(h("ol", { class: "writes" }, batchItems.map(label => h("li", {}, label))));
    if (b.writes.length) {
      rows.push(h("ol", { class: "writes" }, b.writes.map(w =>
        h("li", {}, h("div", {}, w.label), h("div", { class: "muted" }, L.describeKey(w.key)), h("div", {}, "key: ", h("code", {}, w.key)), h("div", {}, "value: ", h("code", {}, w.value))))));
    }
    rows.push(h("div", {}, h("strong", {}, "eth_sendTransaction: "), h("code", { class: "calldata" }, JSON.stringify(b.tx))));
  }
  rows.push(h("div", {}, h("strong", {}, "Expected app UI: "), s.ui));
  if (s.note) rows.push(h("div", {}, h("strong", {}, "Note: "), s.note));
  return h("details", { class: "raw" }, h("summary", {}, "Raw keys / values / expected UI"), rows);
}

function renderCard(s) {
  const card = document.getElementById(`sc-${s.id}`);
  if (!card) return;
  const b = state.built.get(s.id);
  const safety = b?.available ? b.safety : null;
  const badge = safety
    ? h("span", { class: `badge ${safety === SAFE ? "badge-safe" : "badge-reject"}` }, SAFETY_LABEL[safety])
    : h("span", { class: `badge ${s.kind === SAFE ? "badge-safe" : s.kind === REJECT ? "badge-reject" : "badge-dyn"}` }, KIND_LABEL[s.kind]);
  const pending = state.pending.has(s.id);
  const canSend = !!b?.available && !state.guard.blocked && !pending;
  // replaceChildren() neither flattens arrays nor skips null (it would print
  // "null" / "[object HTMLParagraphElement]"), so normalise the list first.
  const parts = [
    h("header", { class: "card-head" }, h("span", { class: "sid" }, s.id), badge),
    h("h3", {}, s.title),
    h("p", { class: "desc" }, s.description),
    b?.available ? h("p", { class: "subject" }, "Applies to: ", b.subject) : null,
    b?.noop ? h("p", { class: "noop" }, b.noop) : null,
    b && !b.available ? h("p", { class: "unavailable" }, b.reason) : null,
    (b?.notes ?? []).map(n => h("p", { class: "noop" }, n)),
    h("button", { class: `send ${safety === SAFE ? "send-safe" : "send-reject"}`, disabled: canSend ? null : "disabled", onclick: () => send(s.id) },
      pending ? "Waiting for the app…" : `Send ${s.id}`),
    resultView(s.id),
    rawView(s, b),
  ];
  card.replaceChildren(...parts.flat().filter(c => c !== null && c !== undefined && c !== false));
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

/** Decodes the calldata with ethers and checks it matches the built writes. */
function crossCheck(b) {
  const parsed = upInterface.parseTransaction({ data: b.tx.data });
  if (!parsed || parsed.name !== b.call) throw new Error(`calldata decodes as ${parsed?.name}, expected ${b.call}`);
  if (b.call === "setData") {
    if (L.lc(parsed.args[0]) !== b.writes[0].key || L.lc(parsed.args[1]) !== b.writes[0].value) throw new Error("setData args mismatch");
  } else if (b.call === "setDataBatch") {
    const [keys, values] = parsed.args;
    if (keys.length !== b.writes.length) throw new Error("setDataBatch length mismatch");
    b.writes.forEach((w, i) => {
      if (L.lc(keys[i]) !== w.key || L.lc(values[i]) !== w.value) throw new Error(`setDataBatch entry ${i} mismatch`);
    });
  } else if (b.call === "transferOwnership") {
    if (!L.sameAddress(parsed.args[0], b.newOwner)) throw new Error("transferOwnership arg mismatch");
  } else if (b.call === "executeBatch") {
    const [ops, targets, values, datas] = parsed.args;
    if (ops.length !== b.calls.length) throw new Error("executeBatch length mismatch");
    b.calls.forEach((c, i) => {
      if (BigInt(ops[i]) !== BigInt(c.op) || !L.sameAddress(targets[i], c.to) || BigInt(values[i]) !== BigInt(c.value) || L.lc(datas[i]) !== L.lc(c.data)) {
        throw new Error(`executeBatch call ${i} mismatch`);
      }
    });
  } else if (b.call === "batchCalls") {
    const [entries] = parsed.args;
    if (entries.length !== b.entries.length) throw new Error("batchCalls length mismatch");
    b.entries.forEach((e, i) => {
      if (L.lc(entries[i]) !== L.lc(L.encodeBatchEntry(e))) throw new Error(`batchCalls entry ${i} mismatch`);
    });
  }
}

async function send(id) {
  const s = scenarioById(id);
  const shownSafety = state.built.get(id)?.safety;
  state.pending.add(id);
  renderCard(s);
  try {
    // Re-read chain id and state so the transaction is built from the state at send time.
    const r = await refresh();
    const g = guardFor(r.account, r.chainId);
    if (g.blocked) throw new Error(`Sending is disabled: ${g.reasons.join(" ")}`);
    if (!r.ctx) throw new Error(r.readError ?? "Could not read the profile's state.");
    const b = buildScenario(s, r.ctx);
    if (!b?.available) throw new Error(b?.reason ?? "scenario not available");
    if (shownSafety === SAFE && b.safety !== SAFE) {
      throw new Error("The on-chain state changed: this scenario is now REJECT ONLY. Check the card and press Send again.");
    }
    crossCheck(b);
    // Checksummed from/to (the app compares with getAddress, so either case works).
    const hash = await rpc("eth_sendTransaction", [{ ...b.tx, from: checksum(b.tx.from), to: checksum(b.tx.to) }]);
    saveResult(id, { kind: "hash", text: String(hash), at: Date.now() });
  } catch (e) {
    const code = e?.code ?? e?.error?.code;
    const rejected = code === 4001 || code === -32003 || /reject|denied|cancel/i.test(e?.message ?? "");
    saveResult(id, { kind: rejected ? "rejected" : "error", text: errorText(e), at: Date.now() });
  } finally {
    state.pending.delete(id);
    renderCard(s);
  }
}

// ---------------------------------------------------------------------------
// Generic permission editor ("Requested permissions")
// ---------------------------------------------------------------------------

const hexOf = bits => L.permissionsHex(bits);

function setEditorAddress(raw, { syncInput = false } = {}) {
  const value = String(raw ?? "").trim();
  if (syncInput) $("#editor-address").value = value;
  if (L.lc(value) === L.lc(editor.address)) return;
  editor.address = value;
  editor.touched = false;
  editor.preset = null;
  editor.addAsController = false;
  editor.result = null;
  editor.readError = null;
  renderEditorPick();
  renderEditor();
  if (L.isAddress(value)) readEditorAddress();
}

function pickEditorAddress(address, { scroll = true } = {}) {
  setEditorAddress(checksum(address), { syncInput: true });
  if (scroll) $("#editor").scrollIntoView({ behavior: "smooth", block: "start" });
}

/** Reads the typed address's three LSP6 keys if the last full read did not include them. */
async function readEditorAddress() {
  const ctx = state.ctx;
  const address = L.lc(editor.address);
  if (!ctx || !state.provider || L.permissionsKey(address) in ctx.kv) return;
  editor.reading = true;
  renderEditor();
  try {
    const keys = [L.permissionsKey(address), L.allowedCallsKey(address), L.allowedDataKey(address)];
    const values = await getDataBatch(keys);
    keys.forEach((k, i) => (ctx.kv[L.lc(k)] = values[i] ?? "0x"));
  } catch (e) {
    editor.readError = `Could not read ${address}: ${errorText(e)}`;
  } finally {
    editor.reading = false;
  }
  if (L.lc(editor.address) === address) renderEditor();
}

/** The quick pick: the live controllers plus the two disposable ones. */
function renderEditorPick() {
  const select = $("#editor-pick");
  const ctx = state.ctx;
  const current = L.lc(editor.address);
  const opts = [h("option", { value: "" }, ctx ? "— pick a live controller —" : "— connect to list the controllers —")];
  if (ctx) {
    for (const c of ctx.controllers.filter(c => c.address)) {
      const tag = c.address === L.DISPOSABLE_1 ? " (disposable-1, SAFE)" : c.address === L.DISPOSABLE_2 ? " (disposable-2, SAFE)" : c.index === 1 ? " (probably this device)" : "";
      opts.push(h("option", { value: c.address, selected: c.address === current ? "selected" : null }, `${c.index === null ? "unlisted" : `#${c.index}`} ${checksum(c.address)}${tag}`));
    }
    for (const d of [ctx.d1, ctx.d2].filter(d => !d.exists)) {
      const name = d.address === L.DISPOSABLE_1 ? "disposable-1" : "disposable-2";
      opts.push(h("option", { value: d.address, selected: d.address === current ? "selected" : null }, `${name} ${checksum(d.address)} (not a controller yet, SAFE)`));
    }
  }
  select.replaceChildren(...opts);
}

/** Current request for the editor, or null when there is nothing to build. */
function editorBuild(ctx = state.ctx) {
  if (!ctx || !L.isAddress(editor.address)) return null;
  return E.buildPermissionRequest(ctx, { address: editor.address, bits: editor.bits, addAsController: editor.addAsController });
}

function bitsDiff(from, to) {
  const added = E.describeBits(to & ~from);
  const removed = E.describeBits(from & ~to);
  const parts = [];
  if (added.text !== "none") parts.push(`+ ${added.text}`);
  if (removed.text !== "none") parts.push(`− ${removed.text}`);
  return parts.join("   ") || "no change";
}

function valueView(label, hex, bits, extra) {
  return h("div", { class: "editor-value" },
    h("div", { class: "editor-value-head" }, h("strong", {}, label), extra ?? null),
    h("code", { class: "hex" }, hex),
    permissionChips(bits));
}

function renderEditor() {
  const body = $("#editor-body");
  const ctx = state.ctx;
  const valid = L.isAddress(editor.address);
  const known = valid && ctx && L.permissionsKey(L.lc(editor.address)) in ctx.kv;
  const target = valid && ctx ? E.editorTarget(ctx, editor.address) : null;
  // Untouched, the requested value follows the on-chain value.
  if (!editor.touched) editor.bits = known ? target.onchain.bits : 0n;
  const onchainBits = known ? target.onchain.bits : 0n;
  const b = known ? editorBuild(ctx) : null;
  const parts = [];

  // Status of the address
  if (editor.address && !valid) parts.push(h("p", { class: "bad small" }, "Not an address (0x + 40 hex characters)."));
  else if (!editor.address) parts.push(h("p", { class: "muted small" }, "Enter an address or pick a controller."));
  else if (!ctx) parts.push(h("p", { class: "muted small" }, "Connect to read the on-chain value."));
  else if (editor.reading) parts.push(h("p", { class: "muted small" }, "Reading the on-chain value…"));
  if (editor.readError) parts.push(h("p", { class: "bad small" }, editor.readError));
  if (target && known) {
    const where = target.disposable
      ? `${target.address === L.DISPOSABLE_1 ? "disposable-1" : "disposable-2"} (nobody holds a key for it) — ${target.listed ? `listed at AddressPermissions[${target.index}]` : "not in AddressPermissions[]"}`
      : target.listed ? `Controller at AddressPermissions[${target.index}]` : "Not a controller of this profile (not in AddressPermissions[])";
    parts.push(h("p", { class: "small" }, where, target.isProfile ? " — this is the profile itself" : ""));
  }

  // On chain / requested
  parts.push(valueView("On chain", known ? (target.onchain.raw === "0x" ? "0x (empty)" : target.onchain.raw) : "—", onchainBits,
    known && target.onchain.problem ? h("span", { class: "chip chip-bad" }, `malformed: ${target.onchain.problem}`) : null));
  parts.push(valueView("Requested", hexOf(editor.bits), editor.bits, h("span", { class: "muted small" }, known ? bitsDiff(onchainBits, editor.bits) : "")));

  // Presets
  parts.push(h("div", { class: "editor-sub" }, h("strong", {}, "Presets applied to the on-chain value")),
    h("div", { class: "presets" }, E.PRESETS.map(p => h("button", {
      class: editor.preset === p.id ? "preset active" : "preset",
      title: p.summary,
      disabled: known ? null : "disabled",
      onclick: () => {
        editor.bits = E.applyPreset(p.id, onchainBits);
        editor.touched = p.id !== "unchanged";
        editor.preset = p.id;
        editor.result = null;
        renderEditor();
      },
    }, p.label))));

  // One checkbox per bit
  parts.push(h("div", { class: "editor-sub" }, h("strong", {}, "Permission bits")),
    h("div", { class: "bits" }, E.EDITOR_BITS.map(bit => {
      const on = (editor.bits & bit.mask) !== 0n;
      const changed = known && on !== ((onchainBits & bit.mask) !== 0n);
      const index = bit.mask.toString(2).length - 1;
      return h("label", { class: `bit${changed ? " bit-changed" : ""}${bit.name.startsWith("SUPER_") ? " bit-super" : ""}` },
        h("input", {
          type: "checkbox",
          checked: on ? "checked" : null,
          onchange: () => {
            editor.bits = E.toggleBit(editor.bits, bit.mask);
            editor.touched = true;
            editor.preset = null;
            editor.result = null;
            renderEditor();
          },
        }),
        h("span", {}, bit.label), h("span", { class: "muted bitno" }, `bit ${index}`));
    })));

  // Add as new controller
  if (target && known && !target.listed) {
    parts.push(h("label", { class: "addnew" },
      h("input", {
        type: "checkbox",
        checked: editor.addAsController ? "checked" : null,
        onchange: e => {
          editor.addAsController = e.target.checked;
          editor.result = null;
          renderEditor();
        },
      }),
      h("span", {}, h("strong", {}, "Add as new controller: "),
        "also append it to AddressPermissions[] (setDataBatch of the array length, the new index and the permissions).")));
  }

  // Safety + send
  const safety = b?.available ? b.safety : null;
  const badge = $("#editor-badge");
  badge.className = `badge ${safety === SAFE ? "badge-safe" : "badge-reject"}`;
  badge.textContent = safety === SAFE ? "SAFE TO SIGN (disposable controller)" : "REJECT ONLY · for screen testing";
  if (b?.available) {
    parts.push(h("p", { class: safety === SAFE ? "ok small" : "bad small" },
      safety === SAFE ? "SAFE TO SIGN: only touches a disposable controller (no key exists for it)."
        : state.guard.mainnet ? "REJECT ONLY — LUKSO MAINNET: this changes a real controller. Look at the confirmation screen, then reject it."
        : "REJECT ONLY: this changes a real controller (or an address you typed). Look at the confirmation screen, then reject it."));
    if (b.noop) parts.push(h("p", { class: "noop" }, b.noop));
    for (const n of b.notes) parts.push(h("p", { class: "noop" }, n));
  }
  const canSend = !!b?.available && !state.guard.blocked && !editor.pending;
  const sendLabel = editor.pending ? "Waiting for the wallet…" : b?.call === "setDataBatch" ? "Send setDataBatch request (add as new controller)" : "Send setData request";
  parts.push(h("button", { class: `send ${safety === SAFE ? "send-safe" : "send-reject"}`, disabled: canSend ? null : "disabled", onclick: () => sendEditor() }, sendLabel));
  if (b?.available && state.guard.blocked && state.account) parts.push(h("p", { class: "muted small" }, `Sending is disabled: ${state.guard.reasons.join(" ")}`));

  // Result line
  if (editor.pending && !editor.sent) {
    parts.push(h("div", { class: "result muted" }, "Re-reading the chain before sending…"));
  } else if (editor.pending) {
    parts.push(h("div", { class: `result ${editor.pendingSafety === SAFE ? "ok" : "bad"}` },
      editor.pendingSafety === SAFE ? "Request sent. Check the wallet: this one is SAFE TO SIGN." : "Request sent. Check the wallet and REJECT it."));
  } else if (editor.result) {
    const r = editor.result;
    parts.push(h("div", { class: `result ${r.kind === "hash" ? "ok" : r.kind === "rejected" ? "warn" : "bad"}` },
      h("span", {}, r.kind === "hash" ? "Signed and sent: " : r.kind === "rejected" ? "Rejected in the wallet: " : "Error: "),
      h("code", {}, r.text), h("span", { class: "muted" }, ` (${new Date(r.at).toLocaleTimeString()})`)));
  }

  // Raw
  if (b?.available) {
    parts.push(h("details", { class: "raw" }, h("summary", {}, "Raw keys / values / transaction"),
      h("ol", { class: "writes" }, b.writes.map(w =>
        h("li", {}, h("div", {}, w.label), h("div", {}, "key: ", h("code", {}, w.key)), h("div", {}, "value: ", h("code", {}, w.value))))),
      h("div", {}, h("strong", {}, `${b.call} → eth_sendTransaction: `), h("code", { class: "calldata" }, JSON.stringify(b.tx)))));
  }
  body.replaceChildren(...parts.flat().filter(c => c !== null && c !== undefined && c !== false));
}

async function sendEditor() {
  const shown = editorBuild();
  if (!shown?.available) return;
  editor.pending = true;
  editor.sent = false;
  editor.pendingSafety = shown.safety;
  editor.result = null;
  renderEditor();
  try {
    // Re-read chain id and state: a stale array length would overwrite another controller's slot.
    const r = await refresh();
    const g = guardFor(r.account, r.chainId);
    if (g.blocked) throw new Error(`Sending is disabled: ${g.reasons.join(" ")}`);
    if (!r.ctx) throw new Error(r.readError ?? "Could not read the profile's state.");
    const b = editorBuild(r.ctx);
    if (!b?.available) throw new Error(b?.reason ?? "nothing to send");
    if (shown.safety === SAFE && b.safety !== SAFE) throw new Error("The on-chain state changed: this request is now REJECT ONLY. Check it and press Send again.");
    const same = b.call === shown.call && b.writes.length === shown.writes.length && b.writes.every((w, i) => w.key === shown.writes[i].key && w.value === shown.writes[i].value);
    if (!same) throw new Error("The on-chain state changed since the request was shown. Check the editor and press Send again.");
    crossCheck(b);
    editor.pendingSafety = b.safety;
    editor.sent = true;
    renderEditor();
    const hash = await rpc("eth_sendTransaction", [{ ...b.tx, from: checksum(b.tx.from), to: checksum(b.tx.to) }]);
    editor.result = { kind: "hash", text: String(hash), at: Date.now() };
  } catch (e) {
    const code = e?.code ?? e?.error?.code;
    const rejected = code === 4001 || code === -32003 || /reject|denied|cancel/i.test(e?.message ?? "");
    editor.result = { kind: rejected ? "rejected" : "error", text: errorText(e), at: Date.now() };
  } finally {
    editor.pending = false;
    editor.sent = false;
    renderEditor();
  }
}

// ---------------------------------------------------------------------------
// Jump to scenario
// ---------------------------------------------------------------------------

function normalizeId(raw) {
  const m = String(raw ?? "").trim().toUpperCase().match(/^([A-IK])\s*0*(\d{1,2})$/);
  return m ? `${m[1]}${m[2].padStart(2, "0")}` : null;
}

function jumpTo(raw, { updateUrl = true } = {}) {
  const id = normalizeId(raw);
  const card = id && document.getElementById(`sc-${id}`);
  const msg = $("#jump-msg");
  if (!card) {
    msg.textContent = raw ? `No scenario “${raw}”.` : "";
    return;
  }
  msg.textContent = "";
  document.querySelectorAll(".card.highlight").forEach(el => el.classList.remove("highlight"));
  card.classList.add("highlight");
  card.querySelector("details")?.setAttribute("open", "");
  card.scrollIntoView({ behavior: "smooth", block: "start" });
  if (updateUrl) {
    const p = new URLSearchParams(location.search);
    p.set("s", id);
    history.replaceState(null, "", `${location.pathname}?${p}`);
  }
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

function boot() {
  const problems = selfTest();
  if (problems.length) {
    $("#selftest").replaceChildren(h("div", { class: "banner banner-bad" }, `Self-test failed, sending disabled: ${problems.join("; ")}`));
    state.selfTestFailed = true;
  }
  $("#scenario-count").textContent = `${SCENARIOS.length} scenarios`;
  useProvider(INJECTED, "injected", injectedLabel());
  state.guard = guardFor(state.account, state.chainId);
  renderSkeleton();
  renderAll();
  $("#connect").addEventListener("click", () => onConnectClick());
  $("#connect-injected").addEventListener("click", () => connectInjected(true));
  $("#disconnect").addEventListener("click", () => onDisconnectClick());
  $("#refresh").addEventListener("click", () => refresh());
  for (const btn of document.querySelectorAll(".network-switch button[data-chain]")) {
    btn.addEventListener("click", () => switchNetwork(btn.dataset.chain));
  }
  $("#editor-address").addEventListener("input", e => setEditorAddress(e.target.value));
  $("#editor-pick").addEventListener("change", e => {
    if (e.target.value) pickEditorAddress(e.target.value, { scroll: false });
  });
  $("#jump-form").addEventListener("submit", e => {
    e.preventDefault();
    jumpTo($("#jump-input").value);
  });
  if (params.get("s")) setTimeout(() => jumpTo(params.get("s"), { updateUrl: false }), 50);
  // Raw provider events only matter while the plain injected provider is in
  // use; the modal's connection is watched through wagmi (watchConnection).
  if (INJECTED?.on) {
    INJECTED.on("accountsChanged", accounts => {
      if (state.providerKind !== "injected") return;
      state.account = accounts?.[0] ? L.lc(accounts[0]) : null;
      refresh();
    });
    INJECTED.on("chainChanged", chainId => {
      if (state.providerKind !== "injected") return;
      state.chainId = chainId;
      refresh();
    });
  }
  // Silent reconnect if the page was already connected (injected provider).
  if (INJECTED) {
    connectInjected(false).then(() => {
      if (params.get("s")) jumpTo(params.get("s"), { updateUrl: false });
    });
  }
  // The connect modal loads in the background; it restores an earlier modal session itself.
  loadModal();
}

boot();
