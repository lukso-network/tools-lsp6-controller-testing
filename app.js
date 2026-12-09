// Page logic: connects to the injected provider (window.lukso / window.ethereum),
// reads the live LSP6 state of the connected Universal Profile, builds every
// scenario from it and sends the chosen one with eth_sendTransaction so the
// Universal Profile app shows its transaction confirmation window.

import * as ethersModule from "./vendor/ethers.min.js";
import * as L from "./lsp6.js";
import { SAFE, REJECT, SAFETY_LABEL, SECTIONS, SCENARIOS, scenarioById, makeContext, buildScenario, extraKeysToRead } from "./catalog.js";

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

const state = {
  provider: window.lukso ?? window.ethereum ?? null,
  account: null,
  chainId: null,
  owner: null,
  ctx: null,
  targetAddress: null,
  blocked: true,
  blockReasons: [],
  readError: null,
  connectError: null,
  built: new Map(),
  pending: new Set(),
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
  if (!state.provider) throw new Error("No injected provider (open this page in the Universal Profile app browser).");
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

/** Reads every key the scenarios need into a lowercase key -> value map. */
async function readState() {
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
  const controllerAddresses = [...new Set([...addresses.filter(a => L.byteLength(a) === 20), ...L.DISPOSABLES])];
  const keys = controllerAddresses.flatMap(a => [L.permissionsKey(a), L.allowedCallsKey(a), L.allowedDataKey(a)]).concat(extraKeysToRead());
  put(keys, await getDataBatch(keys));
  return kv;
}

// ---------------------------------------------------------------------------
// Connect / refresh
// ---------------------------------------------------------------------------

function evaluateGuard() {
  const reasons = [];
  let hard = false;
  if (!state.account) reasons.push("Not connected.");
  if (state.chainId && L.lc(state.chainId) === L.MAINNET_CHAIN_ID) {
    reasons.push("LUKSO MAINNET (0x2a) detected — this page never sends on mainnet.");
    hard = true;
  }
  if (state.chainId && L.lc(state.chainId) !== L.TEST_PROFILE.chainId) reasons.push(`Chain is ${state.chainId}, expected LUKSO Testnet 0x1069 (4201).`);
  if (state.account && !L.sameAddress(state.account, L.TEST_PROFILE.address)) reasons.push(`Connected profile is ${checksum(state.account)}, expected the test profile ${checksum(L.TEST_PROFILE.address)}.`);
  const softOnly = !hard && state.account && reasons.length > 0;
  state.blockReasons = reasons;
  state.overridden = softOnly && ANY_PROFILE;
  state.blocked = hard || !state.account || (reasons.length > 0 && !ANY_PROFILE);
}

async function connect(interactive) {
  state.connectError = null;
  try {
    const accounts = await rpc(interactive ? "eth_requestAccounts" : "eth_accounts");
    state.account = accounts?.[0] ? L.lc(accounts[0]) : null;
    state.chainId = await rpc("eth_chainId");
    if (interactive && !state.account) state.connectError = "The app returned no account (is a profile selected and allowed to connect?).";
  } catch (e) {
    state.connectError = `Connect failed: ${errorText(e)}`;
  }
  await refresh();
}

async function refresh() {
  evaluateGuard();
  state.readError = null;
  if (state.account && !(state.chainId && L.lc(state.chainId) === L.MAINNET_CHAIN_ID)) {
    try {
      const kv = await readState();
      state.ctx = makeContext({ upAddress: state.account, kv, targetAddress: state.targetAddress, ...LSP7_OPTIONS });
      state.targetAddress = state.ctx.target?.address ?? null;
      state.readError = null;
    } catch (e) {
      state.ctx = null;
      state.readError = `Could not read the profile's LSP6 state: ${errorText(e)}`;
    }
    try {
      const ret = await ethCall(upInterface.encodeFunctionData("owner", []));
      [state.owner] = upInterface.decodeFunctionResult("owner", ret);
    } catch {
      state.owner = null;
    }
  } else {
    state.ctx = null;
  }
  renderStatus();
  renderControllers();
  rebuildAll();
}

// ---------------------------------------------------------------------------
// Rendering: status + controllers
// ---------------------------------------------------------------------------

function renderStatus() {
  const box = $("#status");
  box.replaceChildren();
  const chainOk = state.chainId && L.lc(state.chainId) === L.TEST_PROFILE.chainId;
  const isMainnet = state.chainId && L.lc(state.chainId) === L.MAINNET_CHAIN_ID;
  const badge = isMainnet ? h("span", { class: "net net-bad" }, "MAINNET — BLOCKED")
    : chainOk ? h("span", { class: "net net-ok" }, "LUKSO Testnet")
    : state.chainId ? h("span", { class: "net net-warn" }, "Unknown network") : h("span", { class: "net" }, "—");
  box.append(
    h("div", { class: "kv" }, h("span", {}, "Profile"), h("code", {}, state.account ? checksum(state.account) : "not connected")),
    h("div", { class: "kv" }, h("span", {}, "Chain"), h("code", {}, state.chainId ? `${state.chainId} (${parseInt(state.chainId, 16)})` : "—"), badge),
    state.owner ? h("div", { class: "kv" }, h("span", {}, "Owner (KeyManager)"), h("code", {}, checksum(state.owner)),
      L.sameAddress(state.owner, L.TEST_PROFILE.keyManager) ? h("span", { class: "net net-ok" }, "expected") : h("span", { class: "net net-warn" }, "not the test KM")) : null,
  );
  if (!state.provider) box.append(h("div", { class: "banner banner-bad" }, "No injected provider found. Open this page in the Universal Profile app's in-app browser (window.lukso)."));
  if (state.blockReasons.length && state.account) {
    box.append(h("div", { class: `banner ${state.blocked ? "banner-bad" : "banner-warn"}` },
      h("strong", {}, state.blocked ? "Sending is disabled. " : "Override active (?anyProfile=1). "),
      state.blockReasons.join(" "),
      state.blocked && !isMainnet ? " Add ?anyProfile=1 to the URL to override (mainnet stays blocked)." : ""));
  }
  if (state.connectError) box.append(h("div", { class: "banner banner-bad" }, state.connectError));
  if (state.readError) box.append(h("div", { class: "banner banner-bad" }, state.readError));
  $("#connect").textContent = state.account ? "Reconnect / refresh" : "Connect";
}

function permissionChips(bits) {
  const names = L.permissionNames(bits);
  const unknown = L.unknownPermissionBits(bits);
  return h("div", { class: "chips" },
    names.length ? names.map(n => h("span", { class: n.startsWith("SUPER_") ? "chip chip-super" : "chip" }, n)) : h("span", { class: "muted" }, "no permissions"),
    unknown ? h("span", { class: "chip chip-bad" }, `unknown bits 0x${unknown.toString(16)}`) : null);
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
        tags.map(t => h("span", { class: t === "target" ? "tag tag-target" : "tag" }, t))),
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
  state.ctx = makeContext({ upAddress: state.account, kv: state.ctx.kv, targetAddress: state.targetAddress, ...LSP7_OPTIONS });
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
  const canSend = !!b?.available && !state.blocked && !pending;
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
    // Re-read the chain so the transaction is built from the state at send time.
    await refresh();
    if (state.blocked) throw new Error(`Sending is disabled: ${state.blockReasons.join(" ")}`);
    const b = state.built.get(id);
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
    state.provider = null;
  }
  $("#scenario-count").textContent = `${SCENARIOS.length} scenarios`;
  renderSkeleton();
  renderStatus();
  renderControllers();
  rebuildAll();
  $("#connect").addEventListener("click", () => connect(true));
  $("#refresh").addEventListener("click", () => refresh());
  $("#jump-form").addEventListener("submit", e => {
    e.preventDefault();
    jumpTo($("#jump-input").value);
  });
  if (params.get("s")) setTimeout(() => jumpTo(params.get("s"), { updateUrl: false }), 50);
  if (state.provider?.on) {
    state.provider.on("accountsChanged", accounts => {
      state.account = accounts?.[0] ? L.lc(accounts[0]) : null;
      refresh();
    });
    state.provider.on("chainChanged", chainId => {
      state.chainId = chainId;
      refresh();
    });
  }
  // Silent reconnect if the page was already connected.
  if (state.provider) {
    connect(false).then(() => {
      if (params.get("s")) jumpTo(params.get("s"), { updateUrl: false });
    });
  }
}

boot();
