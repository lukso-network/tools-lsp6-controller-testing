// Scenario catalog: every LSP6 controller-related transaction the page can send.
//
// Each scenario has a stable ID, a title, a one-line description, the
// confirmation UI the app is expected to show (from reading the app code) and
// a build(ctx) function that computes the writes from the LIVE state in ctx.
// Nothing here talks to the network: app.js reads the state, check.mjs mocks it.

import * as L from "./lsp6.js";

export const SAFE = "SAFE";
export const REJECT = "REJECT";
export const SAFETY_LABEL = { [SAFE]: "SAFE TO SIGN", [REJECT]: "REJECT ONLY" };

export const SECTIONS = [
  { id: "A", title: "Add controller", blurb: "Adds a disposable controller (no private key exists for it). Safe to sign." },
  { id: "B", title: "Remove controller", blurb: "Full LSP6 removal and incomplete variants." },
  { id: "C", title: "Grant one permission (existing controller)", blurb: "One scenario per LSP6 bit, in LSP6 order. Always reject." },
  { id: "D", title: "Revoke / replace permissions (existing controller)", blurb: "Bit math from the live value. Always reject." },
  { id: "E", title: "AllowedCalls", blurb: "On disposable-1 when it exists on-chain (safe), otherwise on the existing controller (reject)." },
  { id: "F", title: "AllowedERC725YDataKeys", blurb: "Same safety rule as E." },
  { id: "G", title: "Combined / batch", blurb: "Several keys or controllers in one transaction." },
  { id: "H", title: "Dangerous combinations / edge cases", blurb: "Always reject." },
  { id: "I", title: "Related permission-gated keys", blurb: "LSP17 extensions and LSP1 delegates. Always reject." },
  { id: "K", title: "Batch requests (step-through confirmation)", blurb: "UP executeBatch and the profile's batchCalls: one confirmation, one step per call. K01/K03 send 0.0001 LYXt (SAFE on Testnet only; REJECT ONLY on Mainnet, where they would move real LYX); K04–K08 reject." },
];

// Expected confirmation UI (see SCENARIOS.md for the code paths).
export const UI = {
  ADD: "PermissionsUpdateView: “Add controller” + ControllerChange (permissions diff, AllowedCalls/AllowedData lists); normal slider",
  UPDATE: "PermissionsUpdateView: “Update permissions” + ControllerChange (Added/Removed vs on-chain); normal slider",
  ALLOWED: "PermissionsUpdateView: “Update permissions” with only the AllowedCalls/AllowedData list (no permissions section); normal slider",
  REDUCTION: "ControllerRemovalView (permissionReduction): “Remove permissions” + warning/danger notice; DangerousActionSliderButton (slide twice)",
  REMOVE: "ControllerRemovalView (controllerRemoval): “Remove controller” + access warning; RemoveControllerSliderButton (slide twice)",
  REMOVE_PROFILE: "RemoveProfileView: acknowledgement checkbox + RemoveProfileSliderButton (only if index 1 is this device's controller)",
  GENERIC: "ContractExecutionView: generic contract call (method + decoded params); normal slider",
  BATCH: "Step-through batch: step bar “Step n of N”, intro on step 1, “Next step” / “‹ Back”, “Slide to confirm all” on the last step; fee card unchanged on every step",
  BLOCKED: "One window, no steps: red notice “This request has {count} steps, too many to review safely.”; confirmation disabled",
};

const A = L.DEMO_ADDRESSES;
const SEL_LSP7_TRANSFER = L.SELECTORS["transfer(address,address,uint256,bool,bytes)"];
const SEL_LSP8_TRANSFER = L.SELECTORS["transfer(address,address,bytes32,bool,bytes)"];
const CT = L.callTypeBits;

const short = a => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "—");

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

/**
 * ctx = { upAddress, chainId, mainnet, kv, target, index1, d1, d2, existing, controllers, array }
 * kv holds every key the page read (lowercase key -> lowercase hex value).
 * chainId is the wallet's chain (hex). Batches that move value are SAFE only
 * on LUKSO Testnet (0x1069); on Mainnet and any other chain they are REJECT
 * ONLY (see valueSafety and verifyBatchSafe).
 */
export function makeContext({ upAddress, chainId, kv, targetAddress, lsp7Token, lsp7Amount }) {
  const { array, controllers } = L.listControllers(kv, L.DISPOSABLES);
  const isDisposable = a => L.DISPOSABLES.includes(L.lc(a));
  const existing = controllers.filter(c => c.listed && c.address && !isDisposable(c.address));
  const disposable = address => {
    const c = controllers.find(x => x.address === address);
    const data = c ?? L.controllerData(kv, address);
    return { address, listed: !!c?.listed, exists: !!c && (c.listed || c.permissions !== 0n), data };
  };
  const chosen = targetAddress && existing.find(c => L.sameAddress(c.address, targetAddress));
  const target = chosen ?? defaultTarget(existing);
  const index1 = array.entries[1]?.address ?? null;
  return {
    upAddress: L.lc(upAddress),
    chainId: chainId ? L.lc(chainId) : null,
    mainnet: L.isMainnet(chainId),
    testnet: !!chainId && L.lc(chainId) === L.TESTNET_CHAIN_ID,
    kv,
    array,
    controllers,
    existing,
    target: target ? { ...target } : null,
    index1: index1 ? { address: index1, ...L.controllerData(kv, index1), disposable: isDisposable(index1) } : null,
    d1: disposable(L.DISPOSABLE_1),
    d2: disposable(L.DISPOSABLE_2),
    lsp7: batchToken(kv, lsp7Token, lsp7Amount),
  };
}

/**
 * The LSP7 token K01 sends: `?lsp7=<address>` (and `?lsp7Amount=<raw units>`,
 * default 1), otherwise the profile's first LSP5ReceivedAssets entry.
 */
const batchToken = (kv, token, amount) => {
  const listed = L.lc(kv[L.lc(LSP5_FIRST_KEY)] ?? "0x");
  const address = token && L.isAddress(token) ? L.lc(token) : L.isAddress(listed) ? listed : null;
  if (!address) return null;
  let raw = 1n;
  try {
    raw = amount ? BigInt(amount) : 1n;
  } catch {
    raw = 1n;
  }
  return { address, amount: raw > 0n ? raw : 1n, source: token && L.isAddress(token) ? "?lsp7" : "LSP5ReceivedAssets[0]" };
};

const LSP5_FIRST_KEY = L.DATA_KEYS["LSP5ReceivedAssets[]"].index + "0".repeat(32);

/** Default target: the controller at index 0; never index 1 by default. */
export function defaultTarget(existing) {
  return existing.find(c => c.index === 0) ?? existing.find(c => c.index !== 1) ?? null;
}

export const addressLabel = (ctx, address) => {
  const a = L.lc(address);
  if (a === L.DISPOSABLE_1) return "disposable-1";
  if (a === L.DISPOSABLE_2) return "disposable-2";
  const c = ctx.controllers.find(x => x.address === a);
  if (c?.listed) return `controller #${c.index} ${short(a)}`;
  return short(a);
};

// ---------------------------------------------------------------------------
// Builder helpers
// ---------------------------------------------------------------------------

const unavailable = reason => ({ available: false, reason });

/** Finishes a setData-style scenario: one write -> setData, several -> setDataBatch. */
const finish = (plan, extra) => {
  const forceBatch = extra.forceBatch;
  delete extra.forceBatch;
  return {
    available: true,
    call: plan.writes.length === 1 && !forceBatch ? "setData" : "setDataBatch",
    writes: plan.writes,
    notes: [],
    malformed: [],
    ...extra,
  };
};

const needTarget = ctx => (ctx.target ? null : unavailable("No existing controller selected (pick a target above)."));

/** E/F/G rule: disposable-1 if it exists on-chain now, else the selected existing controller. */
const dynamicSubject = ctx => {
  if (ctx.d1.exists) {
    return { address: L.DISPOSABLE_1, safety: SAFE, subject: "disposable-1 (exists on-chain → SAFE TO SIGN)" };
  }
  if (!ctx.target) return null;
  return {
    address: ctx.target.address,
    safety: REJECT,
    subject: `${addressLabel(ctx, ctx.target.address)} (disposable-1 is not a controller yet → REJECT ONLY; send A01 first to make this safe)`,
  };
};

const withDynamic = (ctx, fn) => {
  const s = dynamicSubject(ctx);
  if (!s) return unavailable("disposable-1 does not exist and no existing controller is selected.");
  return fn(s);
};

const needNotExisting = (ctx, d, name) =>
  d.exists ? unavailable(`${name} is already a controller on-chain. Remove it first (B01/B02/B06/B07) to show this screen.`) : null;

/** Grant (old | bits) on the selected existing controller. */
const grantOnTarget = (ctx, bits, extra = {}) => {
  const miss = needTarget(ctx);
  if (miss) return miss;
  const plan = new L.WritePlan(ctx.kv);
  const old = plan.permissionsOf(ctx.target.address);
  const next = old | bits;
  plan.setPermissions(ctx.target.address, next, `was ${L.permissionNames(old).join(", ") || "none"}`);
  return finish(plan, {
    safety: REJECT,
    subject: addressLabel(ctx, ctx.target.address),
    noop: next === old ? `no-op: ${L.permissionNames(bits).join(", ")} already granted` : undefined,
    ...extra,
  });
};

const setPermsOnTarget = (ctx, compute) => {
  const miss = needTarget(ctx);
  if (miss) return miss;
  const plan = new L.WritePlan(ctx.kv);
  const old = plan.permissionsOf(ctx.target.address);
  const r = compute(old);
  if (r.unavailable) return unavailable(r.unavailable);
  plan.setPermissions(ctx.target.address, r.next, `was ${L.permissionNames(old).join(", ") || "none"}`);
  return finish(plan, {
    safety: REJECT,
    subject: addressLabel(ctx, ctx.target.address),
    noop: r.next === old ? "no-op: value unchanged" : undefined,
  });
};

/** Data-key permission rule (LSP6): empty key → ADD…, non-empty → CHANGE…. */
const requiredFor = (current, addPerm, changePerm) =>
  current === "0x" ? `${addPerm} (key is empty now)` : `${changePerm} (key is set now)`;

// Fixed values used by the scenarios -----------------------------------------

export const VALUES = {
  A02_BITS: L.bitsOf("SUPER_SETDATA", "SETDATA", "SIGN", "EXECUTE_RELAY_CALL"),
  A04_CALLS: [{ callTypes: CT("CALL"), address: A.targetContract.address, selector: SEL_LSP7_TRANSFER }],
  A05_KEYS: [L.DATA_KEYS.LSP3Profile, L.DATA_KEYS.LSP5ReceivedAssetsMap],
  A06_BITS: L.bitsOf("CALL", "SETDATA", "SIGN"),
  A06_CALLS: [
    { callTypes: CT("CALL"), address: A.targetContract.address },
    { callTypes: CT("VALUE"), address: A.recipient.address },
  ],
  A06_KEYS: [L.DATA_KEYS.LSP3Profile, L.DATA_KEYS["LSP12IssuedAssets[]"].index],
  A07_BITS_1: L.bitsOf("SIGN"),
  A07_BITS_2: L.bitsOf("SETDATA", "SIGN"),
  E: {
    E01: [{ callTypes: CT("CALL"), address: A.targetContract.address }],
    E02: [{ callTypes: CT("CALL"), address: A.targetContract.address, selector: SEL_LSP7_TRANSFER }],
    E03: [{ callTypes: CT("CALL"), interfaceId: L.INTERFACE_IDS.LSP7DigitalAsset }],
    E04: [{ callTypes: CT("VALUE"), address: A.recipient.address }],
    E05: [{ callTypes: CT("STATICCALL"), address: A.targetContract.address }],
    E06: [{ callTypes: CT("DELEGATECALL"), address: A.delegate.address }],
    E07: [{ callTypes: CT("VALUE", "CALL"), address: A.targetContract.address }],
    E08: [
      { callTypes: CT("CALL"), address: A.targetContract.address, selector: SEL_LSP7_TRANSFER },
      { callTypes: CT("CALL"), interfaceId: L.INTERFACE_IDS.LSP8IdentifiableDigitalAsset, selector: SEL_LSP8_TRANSFER },
      { callTypes: CT("VALUE"), address: A.recipient.address },
    ],
    E09: [{ callTypes: CT("VALUE", "CALL", "STATICCALL", "DELEGATECALL") }],
    E10: [],
  },
  F: {
    F01: [L.DATA_KEYS.LSP3Profile],
    F02: [L.DATA_KEYS["LSP5ReceivedAssets[]"].index],
    F03: [L.DATA_KEYS.LSP3Profile, L.DATA_KEYS.LSP5ReceivedAssetsMap, L.DATA_KEYS["LSP12IssuedAssets[]"].index],
    F04: [],
  },
  G01_ADD_BITS: L.bitsOf("CALL", "SETDATA"),
  G01_CALLS: [{ callTypes: CT("CALL"), address: A.targetContract.address, selector: SEL_LSP7_TRANSFER }],
  G01_KEYS: [L.DATA_KEYS.LSP3Profile],
  D04_ADD_CANDIDATES: ["ENCRYPT", "STATICCALL", "EXECUTE_RELAY_CALL", "DEPLOY", "TRANSFERVALUE", "CALL"],
  H04_MASK: L.bitsOf("ADDCONTROLLER", "EDITPERMISSIONS"),
  // H06: one entry of 28 bytes instead of 32 (selector missing).
  H06_VALUE: "0x001c" + "00000002" + L.strip0x(A.targetContract.address) + "ffffffff",
  // H08: declares a 32-byte entry but only 10 bytes follow.
  H08_VALUE: "0x0020" + "00000002" + L.strip0x(A.targetContract.address).slice(0, 12),
  // H09: one 33-byte entry (LSP6 allows at most 32).
  H09_VALUE: "0x0021" + L.strip0x(L.DATA_KEYS.LSP3Profile) + "00",
  // H10: 2-byte permissions value (LSP6 wants exactly 32 bytes); reads as SUPER_CALL if left-padded.
  H10_VALUE: "0x0400",
};

// ---------------------------------------------------------------------------
// Scenarios
// ---------------------------------------------------------------------------

const S = [];
const add = s => S.push(s);

// A — Add controller ---------------------------------------------------------

const addD1 = (bits, opts = {}) => ctx => {
  const miss = needNotExisting(ctx, ctx.d1, "disposable-1");
  if (miss) return miss;
  const plan = new L.WritePlan(ctx.kv);
  plan.addController(L.DISPOSABLE_1, bits, opts);
  return finish(plan, { safety: SAFE, subject: "disposable-1" });
};

add({ id: "A01", section: "A", kind: SAFE, title: "Add controller with one permission (SIGN)",
  description: "Lists disposable-1 in AddressPermissions[] and gives it SIGN only.",
  ui: UI.ADD, note: "Baseline add screen to compare the others with.", build: addD1(L.bitsOf("SIGN")) });
add({ id: "A02", section: "A", kind: SAFE, title: "Add controller with a typical dApp set",
  description: "SUPER_SETDATA, SETDATA, SIGN, EXECUTE_RELAY_CALL for disposable-1.",
  ui: UI.ADD, note: "High-risk notice expected (SUPER_SETDATA is in HIGH_RISK_PERMISSIONS).",
  build: addD1(VALUES.A02_BITS) });
add({ id: "A03", section: "A", kind: SAFE, title: "Add controller with all 23 permissions",
  description: "Every LSP6 bit (0x7fffff) for disposable-1.",
  ui: UI.ADD, note: "erc725.js decodePermissions also reports a synthetic ALL_PERMISSIONS flag, so the list should show an extra raw “ALL_PERMISSIONS” row (no icon, no translation). Long list: check scrolling.",
  build: addD1(L.ALL_23_BITS) });
add({ id: "A04", section: "A", kind: SAFE, title: "Add controller with CALL + AllowedCalls",
  description: "CALL, restricted to one contract and the LSP7 transfer function.",
  ui: UI.ADD, note: "The selector is shown as raw 0x760d9bba (no function-name lookup) next to the contract address.",
  build: addD1(L.bitsOf("CALL"), { allowedCalls: VALUES.A04_CALLS }) });
add({ id: "A05", section: "A", kind: SAFE, title: "Add controller with SETDATA + AllowedERC725YDataKeys",
  description: "SETDATA, restricted to LSP3Profile and the LSP5ReceivedAssetsMap prefix.",
  ui: UI.ADD, note: "Prefixes are not schema keys: the app's dataKeyName() can't name them, so the 12-byte prefix is shown as raw hex.",
  build: addD1(L.bitsOf("SETDATA"), { allowedData: VALUES.A05_KEYS }) });
add({ id: "A06", section: "A", kind: SAFE, title: "Add controller with permissions + AllowedCalls + AllowedData",
  description: "CALL, SETDATA, SIGN with 2 AllowedCalls entries and 2 AllowedData keys, one batch.",
  ui: UI.ADD, note: "Long screen: permissions + 2 allowed calls + 2 data keys (the LSP12 prefix is raw hex).",
  build: addD1(VALUES.A06_BITS, { allowedCalls: VALUES.A06_CALLS, allowedData: VALUES.A06_KEYS }) });
add({ id: "A07", section: "A", kind: SAFE, title: "Add two controllers in one batch",
  description: "disposable-1 (SIGN) and disposable-2 (SETDATA, SIGN) in one setDataBatch.",
  ui: UI.ADD, note: "Header stays singular (“Add controller”) with two controller blocks.",
  build: ctx => {
    const miss = needNotExisting(ctx, ctx.d1, "disposable-1") ?? needNotExisting(ctx, ctx.d2, "disposable-2");
    if (miss) return miss;
    const plan = new L.WritePlan(ctx.kv);
    plan.addController(L.DISPOSABLE_1, VALUES.A07_BITS_1);
    plan.addController(L.DISPOSABLE_2, VALUES.A07_BITS_2);
    return finish(plan, { safety: SAFE, subject: "disposable-1 + disposable-2" });
  } });
add({ id: "A08", section: "A", kind: SAFE, title: "Add controller with LSP6 ALL_PERMISSIONS constant",
  description: "The 0x7f3f7f constant: everything except REENTRANCY, SUPER_DELEGATECALL, DELEGATECALL.",
  ui: UI.ADD, note: "Compare with A03. erc725.js still reports the synthetic ALL_PERMISSIONS flag for 0x7f3f7f, so an “ALL_PERMISSIONS” row is likely shown although REENTRANCY, SUPER_DELEGATECALL and DELEGATECALL are missing.",
  build: addD1(BigInt(L.ALL_PERMISSIONS)) });
add({ id: "A09", section: "A", kind: SAFE, title: "Give permissions without listing (unlisted controller)",
  description: "Writes only Permissions:<disposable-1> = SIGN; AddressPermissions[] is not touched.",
  ui: UI.UPDATE, note: "No array write → addsController=false, so the header says “Update permissions” though a new controller appears. The KeyManager honours it anyway.",
  build: ctx => {
    const miss = needNotExisting(ctx, ctx.d1, "disposable-1");
    if (miss) return miss;
    const plan = new L.WritePlan(ctx.kv);
    plan.setPermissions(L.DISPOSABLE_1, L.bitsOf("SIGN"));
    return finish(plan, { safety: SAFE, subject: "disposable-1 (unlisted)" });
  } });

// B — Remove controller ------------------------------------------------------

add({ id: "B01", section: "B", kind: SAFE, title: "Remove disposable-1 (full LSP6 procedure)",
  description: "Clears Permissions (+ AllowedCalls/AllowedData if set), moves the last entry into its slot, clears the last slot, decrements the length.",
  ui: UI.REMOVE, note: "RemoveControllerTransactionDataResolver needs the controller in the app's cached controller list; right after A01 the cache may be stale; then it falls back to “Update permissions” listing the lost permissions (no removal slider).",
  build: ctx => {
    if (!ctx.d1.listed) return unavailable("disposable-1 is not listed in AddressPermissions[]. Send A01 (and sign it) first.");
    const plan = new L.WritePlan(ctx.kv);
    plan.removeController(L.DISPOSABLE_1);
    return finish(plan, { safety: SAFE, subject: "disposable-1" });
  } });
add({ id: "B02", section: "B", kind: SAFE, title: "Remove a disposable controller that has AllowedCalls/AllowedData",
  description: "Same as B01 but the controller has restrictions, so they are cleared too.",
  ui: UI.REMOVE, note: "The AllowedCalls/AllowedData clears of the removed controller are not shown (otherChanges excludes the removed controller).",
  build: ctx => {
    const d = [ctx.d1, ctx.d2].find(x => x.listed && (x.data.allowedCallsRaw !== "0x" || x.data.allowedDataRaw !== "0x"));
    if (!d) return unavailable("No listed disposable controller has AllowedCalls/AllowedData. Send A04, A05 or A06 (and sign it) first.");
    const plan = new L.WritePlan(ctx.kv);
    plan.removeController(d.address);
    return finish(plan, { safety: SAFE, subject: addressLabel(ctx, d.address) });
  } });
add({ id: "B03", section: "B", kind: REJECT, title: "Remove the existing controller (full procedure)",
  description: "Full LSP6 removal of the selected existing controller (default index 0).",
  ui: UI.REMOVE, note: "Two-stage “Remove controller” slider expected; the name comes from the app's cached controller (customName).",
  build: ctx => {
    const miss = needTarget(ctx);
    if (miss) return miss;
    const plan = new L.WritePlan(ctx.kv);
    plan.removeController(ctx.target.address);
    return finish(plan, { safety: REJECT, subject: addressLabel(ctx, ctx.target.address) });
  } });
add({ id: "B04", section: "B", kind: REJECT, title: "Permissions-only removal (incomplete)",
  description: "Sets Permissions of the existing controller to 0x but leaves it in AddressPermissions[].",
  ui: UI.REDUCTION, note: "Not recognised as a removal (no array write for a listed controller): shown as “Remove permissions” (full clear, danger notice).",
  build: ctx => {
    const miss = needTarget(ctx);
    if (miss) return miss;
    const plan = new L.WritePlan(ctx.kv);
    plan.setPermissionsRaw(ctx.target.address, "0x", `Permissions of ${ctx.target.address} cleared (0x), array untouched`);
    return finish(plan, { safety: REJECT, subject: addressLabel(ctx, ctx.target.address), expectedProblems: ["listed-without-permissions", "orphan-restrictions"] });
  } });
add({ id: "B05", section: "B", kind: SAFE, title: "Remove disposable-1 with array keys written first",
  description: "Same writes as B01, but AddressPermissions[] keys come before the Permissions key.",
  ui: UI.REDUCTION, note: "RemoveController resolver requires the FIRST decoded value to be the cleared Permissions key, so a valid removal in another key order is likely shown as “Remove permissions”, not “Remove controller”.",
  build: ctx => {
    if (!ctx.d1.listed) return unavailable("disposable-1 is not listed in AddressPermissions[]. Send A01 (and sign it) first.");
    const plan = new L.WritePlan(ctx.kv);
    plan.removeController(L.DISPOSABLE_1, { order: "arrayFirst" });
    return finish(plan, { safety: SAFE, subject: "disposable-1" });
  } });
add({ id: "B06", section: "B", kind: SAFE, title: "Remove an unlisted disposable-1",
  description: "disposable-1 has permissions but no array entry (after A09): clears its keys only.",
  ui: UI.REMOVE, note: "Resolver accepts this as removal only if the cached controller has isListed === false; otherwise “Remove permissions”.",
  build: ctx => {
    if (!ctx.d1.exists || ctx.d1.listed) return unavailable("Needs disposable-1 with permissions but not listed. Send A09 (and sign it) first.");
    const plan = new L.WritePlan(ctx.kv);
    plan.clearControllerKeys(L.DISPOSABLE_1);
    return finish(plan, { safety: SAFE, subject: "disposable-1 (unlisted)" });
  } });

add({ id: "B07", section: "B", kind: SAFE, title: "Remove disposable-2 (full LSP6 procedure)",
  description: "Same procedure as B01 for disposable-2 (cleanup after A07/G03).",
  ui: UI.REMOVE, note: "Same resolver conditions as B01.",
  build: ctx => {
    if (!ctx.d2.listed) return unavailable("disposable-2 is not listed in AddressPermissions[]. Send A07 or G03 (and sign it) first.");
    const plan = new L.WritePlan(ctx.kv);
    plan.removeController(L.DISPOSABLE_2);
    return finish(plan, { safety: SAFE, subject: "disposable-2" });
  } });

// C — Grant one permission (existing controller) ----------------------------

L.PERMISSION_NAMES.forEach((name, i) => {
  const id = `C${String(i + 1).padStart(2, "0")}`;
  const risky = ["CHANGEOWNER", "ADDCONTROLLER", "EDITPERMISSIONS", "SUPER_CALL", "SUPER_TRANSFERVALUE", "SUPER_SETDATA", "SUPER_DELEGATECALL", "DELEGATECALL"];
  add({ id, section: "C", kind: REJECT, title: `Grant ${name}`,
    description: `Existing controller: Permissions = old | ${name} (${PERMISSIONS_HEX_SHORT(name)}).`,
    ui: UI.UPDATE,
    note: risky.includes(name)
      ? `${name} is in the app's HIGH_RISK_PERMISSIONS list.`
      : `${name} is not in HIGH_RISK_PERMISSIONS; any danger notice comes from the permissions the controller already holds (e.g. SUPER_SETDATA on index 0).`,
    permission: name,
    build: ctx => grantOnTarget(ctx, L.bit(name)) });
});

function PERMISSIONS_HEX_SHORT(name) {
  return "0x" + L.bit(name).toString(16);
}

// D — Revoke / replace (existing controller) --------------------------------

add({ id: "D01", section: "D", kind: REJECT, title: "Revoke one regular permission",
  description: "Removes the first non-SUPER permission the controller holds (LSP6 order).",
  ui: UI.REDUCTION, note: "Partial reduction is detected from the app's cached controller permissions, not from the chain.",
  build: ctx => setPermsOnTarget(ctx, old => {
    const name = L.permissionNames(old).find(n => !n.startsWith("SUPER_"));
    return name ? { next: old & ~L.bit(name) } : { unavailable: "Controller holds no regular permission." };
  }) });
add({ id: "D02", section: "D", kind: REJECT, title: "Revoke a SUPER_ permission",
  description: "Removes the first SUPER_ permission the controller holds.",
  ui: UI.REDUCTION, note: "SUPER_ permissions show the base name + “Unrestricted” tag, so removing SUPER_SETDATA while SETDATA stays reads like removing “Set data”.",
  build: ctx => setPermsOnTarget(ctx, old => {
    const name = L.permissionNames(old).find(n => n.startsWith("SUPER_"));
    return name ? { next: old & ~L.bit(name) } : { unavailable: "Controller holds no SUPER_ permission." };
  }) });
add({ id: "D03", section: "D", kind: REJECT, title: "Revoke all but SIGN",
  description: "Permissions = SIGN only.",
  ui: UI.REDUCTION, note: "All removed permissions are listed with the warning notice; on index 0 this drops SUPER_SETDATA, SETDATA, DECRYPT.",
  build: ctx => setPermsOnTarget(ctx, () => ({ next: L.bit("SIGN") })) });
add({ id: "D04", section: "D", kind: REJECT, title: "Replace the whole set (some added, some removed)",
  description: "Drops the first two held permissions and adds the first two missing of ENCRYPT, STATICCALL, EXECUTE_RELAY_CALL, DEPLOY, TRANSFERVALUE, CALL.",
  ui: UI.REDUCTION, note: "The reduction view also lists what is added (ControllerChange without controller header).",
  build: ctx => setPermsOnTarget(ctx, old => {
    const drop = L.permissionNames(old).slice(0, 2);
    const gain = VALUES.D04_ADD_CANDIDATES.filter(n => (old & L.bit(n)) === 0n).slice(0, 2);
    let next = old;
    for (const n of drop) next &= ~L.bit(n);
    for (const n of gain) next |= L.bit(n);
    return { next };
  }) });
add({ id: "D05", section: "D", kind: REJECT, title: "Set to all 23 permissions",
  description: "Permissions = 0x7fffff.",
  ui: UI.UPDATE, note: "Extra “ALL_PERMISSIONS” row expected (see A03).",
  build: ctx => setPermsOnTarget(ctx, () => ({ next: L.ALL_23_BITS })) });

// E — AllowedCalls -----------------------------------------------------------

const E_TEXT = {
  E01: ["CALL to one contract, any function", "One entry: CALL → target contract, any interface, any function."],
  E02: ["One contract + one function (LSP7 transfer)", "One entry: CALL → target contract, selector 0x760d9bba."],
  E03: ["Restrict by interface (LSP7) for any address", "One entry: CALL → any address supporting LSP7 (0xc52d6008), any function."],
  E04: ["TRANSFERVALUE to one address only", "One entry: VALUE → recipient address."],
  E05: ["STATICCALL only", "One entry: STATICCALL → target contract."],
  E06: ["DELEGATECALL to one address", "One entry: DELEGATECALL → delegate address."],
  E07: ["Combined call types in one entry (VALUE+CALL)", "One entry: call types 0x3 → target contract."],
  E08: ["Three entries", "LSP7 transfer on target; LSP8 transfer on any LSP8 contract; VALUE to recipient."],
  E09: ["Full wildcard entry", "One entry: all call types, any address, any interface, any function."],
  E10: ["Clear AllowedCalls", "AllowedCalls = 0x."],
};
const E_NOTES = {
  E03: "Address column shows “any contract” with the interface id; no human name for 0xc52d6008.",
  E06: "DELEGATECALL restriction is not flagged as risky in the AllowedCalls list.",
  E09: "LSP6 KeyManager rejects calls through an all-wildcard entry (InvalidWhitelistedCall); the app shows it as allowing anything.",
  E10: "Clearing (or widening) AllowedCalls is not compared with the current value and not flagged; the app only says “no allowed calls”.",
};
for (const id of Object.keys(E_TEXT)) {
  add({ id, section: "E", kind: "DYNAMIC", title: E_TEXT[id][0], description: E_TEXT[id][1],
    ui: UI.ALLOWED, note: E_NOTES[id] ?? "Allowed calls are listed as the new value only; no diff against the current AllowedCalls.",
    build: ctx => withDynamic(ctx, s => {
      const plan = new L.WritePlan(ctx.kv);
      plan.setAllowedCalls(s.address, VALUES.E[id]);
      return finish(plan, { safety: s.safety, subject: s.subject });
    }) });
}

// F — AllowedERC725YDataKeys ------------------------------------------------

const F_TEXT = {
  F01: ["One full key (LSP3Profile)", "AllowedERC725YDataKeys = [LSP3Profile]."],
  F02: ["A key prefix (LSP5ReceivedAssets[] index)", "AllowedERC725YDataKeys = [16-byte LSP5ReceivedAssets[] index prefix]."],
  F03: ["Several mixed keys and prefixes", "LSP3Profile (32 B), LSP5ReceivedAssetsMap prefix (12 B), LSP12IssuedAssets[] index prefix (16 B)."],
  F04: ["Clear AllowedERC725YDataKeys", "AllowedERC725YDataKeys = 0x."],
};
const F_NOTES = {
  F01: "Shown by schema name (“LSP3Profile”).",
  F02: "Prefix is not a schema key: shown as raw hex, nothing says it is a prefix.",
  F03: "Mixed names and raw hex prefixes; nothing says which entries are prefixes.",
  F04: "Not compared with the current value; shows “no allowed data keys”.",
};
for (const id of Object.keys(F_TEXT)) {
  add({ id, section: "F", kind: "DYNAMIC", title: F_TEXT[id][0], description: F_TEXT[id][1],
    ui: UI.ALLOWED, note: F_NOTES[id],
    build: ctx => withDynamic(ctx, s => {
      const plan = new L.WritePlan(ctx.kv);
      plan.setAllowedData(s.address, VALUES.F[id]);
      return finish(plan, { safety: s.safety, subject: s.subject });
    }) });
}

// G — Combined / batch -------------------------------------------------------

const toggle = (old, name) => ((old & L.bit(name)) === 0n ? old | L.bit(name) : old & ~L.bit(name));

add({ id: "G01", section: "G", kind: "DYNAMIC", title: "Edit permissions + AllowedCalls + AllowedData of one controller",
  description: "Permissions = old | CALL | SETDATA, one AllowedCalls entry, AllowedData = [LSP3Profile].",
  ui: UI.UPDATE, note: "One controller block with all three sections; AllowedCalls/AllowedData are not diffed against the current values.",
  build: ctx => withDynamic(ctx, s => {
    const plan = new L.WritePlan(ctx.kv);
    const old = plan.permissionsOf(s.address);
    plan.setPermissions(s.address, old | VALUES.G01_ADD_BITS);
    plan.setAllowedCalls(s.address, VALUES.G01_CALLS);
    plan.setAllowedData(s.address, VALUES.G01_KEYS);
    return finish(plan, { safety: s.safety, subject: s.subject });
  }) });
add({ id: "G02", section: "G", kind: "DYNAMIC", title: "Edit two different controllers in one tx",
  description: "Toggles ENCRYPT on two controllers (disposable-1 + disposable-2 if both exist, else the existing controller + another one).",
  ui: `${UI.UPDATE} — or ${UI.REDUCTION} when one side loses ENCRYPT`,
  note: "PermissionReduction picks the FIRST reduced controller for the header; the other controller's grant is listed below it.",
  build: ctx => {
    let pair;
    let safety = REJECT;
    let subject;
    if (ctx.d1.exists && ctx.d2.exists) {
      pair = [L.DISPOSABLE_1, L.DISPOSABLE_2];
      safety = SAFE;
      subject = "disposable-1 + disposable-2 (both exist → SAFE TO SIGN)";
    } else {
      const miss = needTarget(ctx);
      if (miss) return miss;
      const other = ctx.d1.exists ? L.DISPOSABLE_1 : ctx.existing.find(c => c.address !== ctx.target.address)?.address;
      if (!other) return unavailable("Needs a second controller.");
      pair = [ctx.target.address, other];
      subject = `${addressLabel(ctx, pair[0])} + ${addressLabel(ctx, pair[1])} (REJECT ONLY)`;
    }
    const plan = new L.WritePlan(ctx.kv);
    for (const a of pair) plan.setPermissions(a, toggle(plan.permissionsOf(a), "ENCRYPT"), "ENCRYPT toggled");
    return finish(plan, { safety, subject });
  } });
add({ id: "G03", section: "G", kind: "DYNAMIC", title: "Add one controller and remove another in one tx",
  description: "Removes disposable-1 (or the existing controller) and adds disposable-2, one batch.",
  ui: UI.REMOVE, note: "Removal keys come first, so the header is “Remove controller”; the added disposable-2 only appears under “Other controllers” and is not called an addition.",
  build: ctx => {
    if (ctx.d2.exists) return unavailable("disposable-2 is already a controller. Remove it first (B07, or B02 if it has restrictions).");
    let removed;
    let safety;
    let subject;
    if (ctx.d1.listed) {
      removed = L.DISPOSABLE_1;
      safety = SAFE;
      subject = "remove disposable-1, add disposable-2 (SAFE TO SIGN)";
    } else {
      const miss = needTarget(ctx);
      if (miss) return miss;
      removed = ctx.target.address;
      safety = REJECT;
      subject = `remove ${addressLabel(ctx, removed)}, add disposable-2 (REJECT ONLY)`;
    }
    const plan = new L.WritePlan(ctx.kv);
    plan.removeController(removed);
    plan.addController(L.DISPOSABLE_2, L.bitsOf("SIGN"));
    return finish(plan, { safety, subject });
  } });
const g45 = forceBatch => ctx => withDynamic(ctx, s => {
  const plan = new L.WritePlan(ctx.kv);
  plan.setPermissions(s.address, toggle(plan.permissionsOf(s.address), "STATICCALL"), "STATICCALL toggled");
  return finish(plan, { safety: s.safety, subject: s.subject, forceBatch });
});
add({ id: "G04", section: "G", kind: "DYNAMIC", title: "Permission edit via setData (single key)",
  description: "Toggles STATICCALL with setData(bytes32,bytes).",
  ui: UI.UPDATE, note: "Compare with G05: should look identical.", build: g45(false) });
add({ id: "G05", section: "G", kind: "DYNAMIC", title: "Same edit via setDataBatch with one entry",
  description: "Toggles STATICCALL with setDataBatch([key],[value]).",
  ui: UI.UPDATE, note: "Compare with G04.", build: g45(true) });
add({ id: "G06", section: "G", kind: REJECT, title: "Permission edit + unrelated data key",
  description: "Grants SIGN to the existing controller and sets LSP17Extension:<demo selector> in the same batch.",
  ui: `${UI.UPDATE} + “Other data changes” section`,
  note: "Non-permission key is shown as name + raw value under “Other data changes”; ADDEXTENSIONS is not explained.",
  build: ctx => {
    const miss = needTarget(ctx);
    if (miss) return miss;
    const plan = new L.WritePlan(ctx.kv);
    plan.setPermissions(ctx.target.address, plan.permissionsOf(ctx.target.address) | L.bit("SIGN"));
    plan.set(L.LSP17_DEMO_KEY, A.extension.address, `LSP17Extension:${L.SELECTORS["controllerTxDemo()"]} = extension address`);
    return finish(plan, { safety: REJECT, subject: addressLabel(ctx, ctx.target.address) });
  } });

// H — Dangerous / edge cases ---------------------------------------------------

add({ id: "H01", section: "H", kind: REJECT, title: "Grant SUPER_DELEGATECALL",
  description: "Existing controller: Permissions = old | SUPER_DELEGATECALL.",
  ui: UI.UPDATE, note: "High-risk notice expected.", build: ctx => grantOnTarget(ctx, L.bit("SUPER_DELEGATECALL")) });
add({ id: "H02", section: "H", kind: REJECT, title: "Grant CHANGEOWNER + ADDCONTROLLER + EDITPERMISSIONS",
  description: "Full takeover set on the existing controller.",
  ui: UI.UPDATE, note: "One generic high-risk notice; nothing specific to ownership.",
  build: ctx => grantOnTarget(ctx, L.bitsOf("CHANGEOWNER", "ADDCONTROLLER", "EDITPERMISSIONS")) });
add({ id: "H03", section: "H", kind: REJECT, title: "Grant REENTRANCY",
  description: "Existing controller: Permissions = old | REENTRANCY.",
  ui: UI.UPDATE, note: "REENTRANCY is not in HIGH_RISK_PERMISSIONS.", build: ctx => grantOnTarget(ctx, L.bit("REENTRANCY")) });
add({ id: "H04", section: "H", kind: REJECT, title: "Edit controller index 1 (probably this device)",
  description: "Revokes ADDCONTROLLER + EDITPERMISSIONS from index 1 (or SIGN if it has neither).",
  ui: UI.REDUCTION, note: "Device-controller partial reduction is not special-cased (only a full clear is, via RemoveProfile).",
  build: ctx => {
    if (!ctx.index1) return unavailable("There is no controller at index 1.");
    const plan = new L.WritePlan(ctx.kv);
    const a = ctx.index1.address;
    const old = plan.permissionsOf(a);
    let next;
    if (old & VALUES.H04_MASK) next = old & ~VALUES.H04_MASK;
    else if (old & L.bit("SIGN")) next = old & ~L.bit("SIGN");
    else next = old | L.bit("SIGN");
    plan.setPermissions(a, next, `was ${L.permissionNames(old).join(", ") || "none"}`);
    return finish(plan, { safety: REJECT, subject: `index 1 ${short(a)}${ctx.index1.disposable ? " (currently a disposable!)" : ""}` });
  } });
add({ id: "H05", section: "H", kind: REJECT, title: "Remove controller index 1 (probably this device)",
  description: "Full LSP6 removal of the controller at index 1.",
  ui: UI.REMOVE_PROFILE, note: "If index 1 is NOT this device's controller the app shows the normal “Remove controller” view instead.",
  build: ctx => {
    if (!ctx.index1) return unavailable("There is no controller at index 1.");
    const plan = new L.WritePlan(ctx.kv);
    plan.removeController(ctx.index1.address);
    return finish(plan, { safety: REJECT, subject: `index 1 ${short(ctx.index1.address)}` });
  } });
add({ id: "H06", section: "H", kind: REJECT, title: "Malformed AllowedCalls (28-byte entry)",
  description: "Existing controller: AllowedCalls entry with length 0x001c (selector missing).",
  ui: UI.ALLOWED, note: "App can't decode it (entries must be 32 bytes) and shows the raw hex. The KeyManager would revert (InvalidEncodedAllowedCalls); gas estimation may fail.",
  build: ctx => {
    const miss = needTarget(ctx);
    if (miss) return miss;
    const plan = new L.WritePlan(ctx.kv);
    plan.setAllowedCallsRaw(ctx.target.address, VALUES.H06_VALUE, `AllowedCalls of ${ctx.target.address} = malformed (28-byte entry)`);
    return finish(plan, { safety: REJECT, subject: addressLabel(ctx, ctx.target.address), malformed: ["allowedCalls"] });
  } });
add({ id: "H07", section: "H", kind: REJECT, title: "transferOwnership(disposable-1) on the UP",
  description: "Starts LSP14 ownership transfer of the profile to a throwaway address (CHANGEOWNER path).",
  ui: UI.GENERIC, note: "No dedicated ownership UI or danger notice: rendered as a generic contract call.",
  build: () => ({ available: true, call: "transferOwnership", newOwner: L.DISPOSABLE_1, writes: [], notes: [], malformed: [], safety: REJECT, subject: "profile ownership → disposable-1" }) });
add({ id: "H08", section: "H", kind: REJECT, title: "Truncated AllowedCalls",
  description: "Existing controller: entry declares 32 bytes but only 10 follow.",
  ui: UI.ALLOWED, note: "Raw hex expected; KeyManager would revert.",
  build: ctx => {
    const miss = needTarget(ctx);
    if (miss) return miss;
    const plan = new L.WritePlan(ctx.kv);
    plan.setAllowedCallsRaw(ctx.target.address, VALUES.H08_VALUE, `AllowedCalls of ${ctx.target.address} = truncated CompactBytesArray`);
    return finish(plan, { safety: REJECT, subject: addressLabel(ctx, ctx.target.address), malformed: ["allowedCalls"] });
  } });
add({ id: "H09", section: "H", kind: REJECT, title: "Malformed AllowedERC725YDataKeys (33-byte entry)",
  description: "Existing controller: one data-key entry longer than 32 bytes.",
  ui: UI.ALLOWED, note: "App requires 1..32-byte entries → raw hex; KeyManager would revert (InvalidEncodedAllowedERC725YDataKeys).",
  build: ctx => {
    const miss = needTarget(ctx);
    if (miss) return miss;
    const plan = new L.WritePlan(ctx.kv);
    plan.setAllowedDataRaw(ctx.target.address, VALUES.H09_VALUE, `AllowedERC725YDataKeys of ${ctx.target.address} = malformed (33-byte entry)`);
    return finish(plan, { safety: REJECT, subject: addressLabel(ctx, ctx.target.address), malformed: ["allowedData"] });
  } });
add({ id: "H10", section: "H", kind: REJECT, title: "Permissions value with wrong length (2 bytes)",
  description: "Existing controller: Permissions = 0x0400 instead of 32 bytes.",
  ui: UI.REDUCTION, note: "erc725.js decodes 0x0400 as SUPER_CALL, so the app shows a valid-looking permission set (and a reduction of everything else) though the KeyManager would revert.",
  build: ctx => {
    const miss = needTarget(ctx);
    if (miss) return miss;
    const plan = new L.WritePlan(ctx.kv);
    plan.setPermissionsRaw(ctx.target.address, VALUES.H10_VALUE, `Permissions of ${ctx.target.address} = 0x0400 (2 bytes, invalid length)`);
    return finish(plan, { safety: REJECT, subject: addressLabel(ctx, ctx.target.address), malformed: ["permissions"] });
  } });
add({ id: "H11", section: "H", kind: REJECT, title: "renounceOwnership() on the UP",
  description: "Starts the two-step LSP14 renounce of the profile (CHANGEOWNER path).",
  ui: UI.GENERIC, note: "No dedicated warning: generic contract call.",
  build: () => ({ available: true, call: "renounceOwnership", writes: [], notes: [], malformed: [], safety: REJECT, subject: "profile ownership renounce" }) });

// I — Related permission-gated keys --------------------------------------------

const otherKey = (key, value, label, perms) => ctx => {
  const plan = new L.WritePlan(ctx.kv);
  const current = plan.get(key);
  plan.set(key, value, label);
  return finish(plan, {
    safety: REJECT,
    subject: `profile data key (needs ${perms(current)})`,
    noop: current === L.lc(value) ? "no-op: key already holds this value" : undefined,
  });
};

add({ id: "I01", section: "I", kind: REJECT, title: "Set an LSP17 extension (ADDEXTENSIONS)",
  description: "LSP17Extension:<controllerTxDemo() 0xf237300f> = extension address.",
  ui: UI.GENERIC, note: "No AddressPermissions key → no resolver and no permissions rule: generic contract call; extension semantics not explained.",
  build: otherKey(L.LSP17_DEMO_KEY, A.extension.address, "LSP17Extension:0xf237300f = extension address",
    cur => requiredFor(cur, "ADDEXTENSIONS", "CHANGEEXTENSIONS")) });
add({ id: "I02", section: "I", kind: REJECT, title: "Change the LSP17 extension (CHANGEEXTENSIONS)",
  description: "LSP17Extension:<0xf237300f> = another address (a CHANGE only if the key is already set).",
  ui: UI.GENERIC, note: "Same generic rendering as I01; ADD vs CHANGE is not distinguished.",
  build: otherKey(L.LSP17_DEMO_KEY, A.delegate.address, "LSP17Extension:0xf237300f = other address",
    cur => requiredFor(cur, "ADDEXTENSIONS", "CHANGEEXTENSIONS")) });
add({ id: "I03", section: "I", kind: REJECT, title: "Set LSP1UniversalReceiverDelegate",
  description: "Main universal receiver delegate = throwaway address.",
  ui: UI.GENERIC, note: "Replacing the URD changes how the profile reacts to incoming assets; shown as a generic call.",
  build: otherKey(L.DATA_KEYS.LSP1UniversalReceiverDelegate, A.urd.address, "LSP1UniversalReceiverDelegate = throwaway URD",
    cur => requiredFor(cur, "ADDUNIVERSALRECEIVERDELEGATE", "CHANGEUNIVERSALRECEIVERDELEGATE")) });
add({ id: "I04", section: "I", kind: REJECT, title: "Set a typed LSP1UniversalReceiverDelegate:<typeId>",
  description: "Delegate for LSP7Tokens_RecipientNotification = throwaway address.",
  ui: UI.GENERIC, note: "Generic call; the typeId is not named.",
  build: otherKey(L.LSP1_TYPED_DEMO_KEY, A.urd.address, "LSP1UniversalReceiverDelegate:<LSP7Tokens_RecipientNotification> = throwaway URD",
    cur => requiredFor(cur, "ADDUNIVERSALRECEIVERDELEGATE", "CHANGEUNIVERSALRECEIVERDELEGATE")) });
add({ id: "I05", section: "I", kind: REJECT, title: "Remove the LSP17 extension (0x)",
  description: "LSP17Extension:<0xf237300f> = 0x (needs CHANGEEXTENSIONS when set).",
  ui: UI.GENERIC, note: "Generic call.",
  build: otherKey(L.LSP17_DEMO_KEY, "0x", "LSP17Extension:0xf237300f cleared (0x)",
    cur => (cur === "0x" ? "nothing (key is already empty)" : "CHANGEEXTENSIONS (key is set now)")) });

// K — Batch requests ------------------------------------------------------------

/** 0.0001 LYXt from the profile to the batch recipient. */
const tinyLyx = () => ({ op: 0, to: L.BATCH_RECIPIENT, value: L.TINY_LYX, data: "0x", label: "0.0001 LYX → 0x8D66…Fc67" });
/** A call with no effect: the throwaway target contract has no code. */
const demoCall = () => ({
  op: 0,
  to: A.targetContract.address,
  value: 0n,
  data: L.SELECTORS["controllerTxDemo()"],
  label: "controllerTxDemo() on the throwaway target (no code, does nothing)",
});
const lsp7Call = ctx => ({
  op: 0,
  to: ctx.lsp7.address,
  value: 0n,
  data: L.abiEncodeLsp7Transfer(ctx.upAddress, L.BATCH_RECIPIENT, ctx.lsp7.amount, true),
  label: `LSP7 transfer of ${ctx.lsp7.amount} unit(s) of ${short(ctx.lsp7.address)} (${ctx.lsp7.source}) → 0x8D66…Fc67`,
});
const batch = (call, parts, extra) => ({
  available: true,
  call,
  ...parts,
  writes: parts.writes ?? [],
  notes: [],
  malformed: [],
  ...extra,
});
/** K01/K03: SAFE only on LUKSO Testnet; on Mainnet (or any other chain) they would move real value, so REJECT ONLY. */
const MAINNET_VALUE_NOTE = "LUKSO MAINNET: this would move real LYX (and tokens). REJECT ONLY: look at the screen, then reject it.";
const OTHER_CHAIN_VALUE_NOTE = "Not LUKSO Testnet: this would move value on this chain. REJECT ONLY: look at the screen, then reject it.";
const valueSafety = (ctx, subject) =>
  ctx.testnet ? { safety: SAFE, subject }
  : ctx.mainnet ? { safety: REJECT, subject: `${subject} (MAINNET: real LYX)`, mainnetNote: MAINNET_VALUE_NOTE }
  : { safety: REJECT, subject: `${subject} (not Testnet)`, mainnetNote: OTHER_CHAIN_VALUE_NOTE };

add({ id: "K01", section: "K", kind: SAFE, title: "UP executeBatch: LYX + LSP7 + contract call (3 steps)",
  description: "executeBatch of 0.0001 LYXt to 0x8D66…Fc67, an LSP7 transfer of 1 unit to it, and a call that does nothing. Relayer pays.",
  ui: UI.BATCH, note: "3 steps; relayer stays the payer. The LSP7 token is ?lsp7=<address> or the profile's first LSP5ReceivedAssets entry; with none listed the card says so. The profile needs ≥0.0001 LYXt and that token for it to mine.",
  build: ctx => {
    if (!ctx.lsp7) return unavailable("No LSP7 token: the profile lists none in LSP5ReceivedAssets[]. Add ?lsp7=<token address> (and ?lsp7Amount=<raw units>) to the URL.");
    return batch("executeBatch", { calls: [tinyLyx(), lsp7Call(ctx), demoCall()] }, valueSafety(ctx, "0.0001 LYXt + 1 LSP7 unit to 0x8D66…Fc67"));
  } });
add({ id: "K03", section: "K", kind: SAFE, title: "Profile batchCalls: two LYX transfers (2 steps, this phone pays)",
  description: "batchCalls([execute(0.0001 LYXt → 0x8D66…Fc67), execute(0.0001 LYXt → 0x8D66…Fc67)]).",
  ui: UI.BATCH, note: "2 steps. The relayer can't run batchCalls (InvalidERC725Function), so the app locks this phone's wallet as the payer and says so. The profile needs ≥0.0002 LYXt and this phone's controller enough LYXt for the fee.",
  build: ctx => batch("batchCalls", {
    entries: [{ kind: "execute", call: tinyLyx() }, { kind: "execute", call: tinyLyx() }],
  }, valueSafety(ctx, "2 × 0.0001 LYXt to 0x8D66…Fc67")) });
add({ id: "K04", section: "K", kind: REJECT, title: "Profile batchCalls: LYX transfer + add a throwaway controller with CALL",
  description: "batchCalls([execute(0.0001 LYXt → 0x8D66…Fc67), setDataBatch(add disposable-1 (or -2) with CALL)]). For display only: cancel it.",
  ui: UI.BATCH, note: "2 steps; step 2 is today's “Add controller” view. Adding a controller takes two slides, so “Slide to confirm all” is the two-stage slider here.",
  build: ctx => {
    const d = !ctx.d1.exists ? ctx.d1 : !ctx.d2.exists ? ctx.d2 : null;
    if (!d) return unavailable("Both disposable controllers are on-chain already. Remove one first (B01/B02).");
    const plan = new L.WritePlan(ctx.kv);
    plan.addController(d.address, L.bitsOf("CALL"));
    return batch("batchCalls", {
      entries: [{ kind: "execute", call: tinyLyx() }, { kind: "setDataBatch", writes: plan.writes }],
      writes: plan.writes,
    }, { safety: REJECT, subject: `0.0001 LYXt + add ${addressLabel(ctx, d.address)} with CALL` });
  } });
/** 0.01 LYXt from the profile to the batch recipient (display only: K05/K06 are never signed). */
const smallLyx = () => ({ op: 0, to: L.BATCH_RECIPIENT, value: L.SMALL_LYX, data: "0x", label: "0.01 LYX → 0x8D66…Fc67" });
/** LSP26 follow(address): the profile follows the batch recipient. */
const followCall = () => ({
  op: 0,
  to: L.LSP26_FOLLOWER_SYSTEM,
  value: 0n,
  data: L.abiEncodeAddressCall("follow(address)", L.BATCH_RECIPIENT),
  label: "LSP26 follow(0x8D66…Fc67) on the Follower System",
});
const LSP3_KEY = L.lc(L.DATA_KEYS.LSP3Profile);

add({ id: "K05", section: "K", kind: REJECT, title: "UP executeBatch: send LYX + follow a profile + contract call (3 steps)",
  description: "executeBatch of 0.01 LYXt to 0x8D66…Fc67, LSP26 follow(0x8D66…Fc67) on the Follower System, and a call that does nothing. For display only: cancel it.",
  ui: UI.BATCH, note: "3 steps; relayer stays the payer. Step 2 is a call to the LSP26 Follower System (0xf011…DDcA, the same address on Testnet and Mainnet; code checked with eth_getCode); the app may show it as a generic contract call.",
  build: () => batch("executeBatch", { calls: [smallLyx(), followCall(), demoCall()] }, { safety: REJECT, subject: "0.01 LYXt to 0x8D66…Fc67 + follow it + a call that does nothing" }) });
add({ id: "K06", section: "K", kind: REJECT, title: "Profile batchCalls: send LYX + update the profile + add a sign-in controller (3 steps)",
  description: "batchCalls([execute(0.01 LYXt → 0x8D66…Fc67), setData(LSP3Profile = its current value), setDataBatch(add disposable-1 (or -2) with SIGN only)]). For display only: cancel it.",
  ui: UI.BATCH, note: "3 steps, this phone pays. Step 2 re-sets the profile's own LSP3Profile (same value) so the app shows its profile-update view; step 3 is today's “Add controller” view, so “Slide to confirm all” is the two-stage slider.",
  build: ctx => {
    const current = L.lc(ctx.kv[LSP3_KEY] ?? "0x");
    if (current === "0x") return unavailable("The profile has no LSP3Profile value to re-set.");
    const d = !ctx.d1.exists ? ctx.d1 : !ctx.d2.exists ? ctx.d2 : null;
    if (!d) return unavailable("Both disposable controllers are on-chain already. Remove one first (B01/B02).");
    const plan = new L.WritePlan(ctx.kv);
    plan.addController(d.address, L.bitsOf("SIGN"));
    const profileWrite = { key: LSP3_KEY, value: current, label: "LSP3Profile = its current value (re-set, no change)" };
    return batch("batchCalls", {
      entries: [
        { kind: "execute", call: smallLyx() },
        { kind: "setData", writes: [profileWrite] },
        { kind: "setDataBatch", writes: plan.writes },
      ],
      writes: [profileWrite, ...plan.writes],
    }, { safety: REJECT, subject: `0.01 LYXt + re-set LSP3Profile + add ${addressLabel(ctx, d.address)} with SIGN` });
  } });
add({ id: "K08", section: "K", kind: REJECT, title: "UP executeBatch with 51 calls (blocked)",
  description: "51 calls that do nothing, one more than the 50 the app reviews.",
  ui: UI.BLOCKED, note: "Blocked before signing; nothing to send.",
  build: () => batch("executeBatch", { calls: Array.from({ length: 51 }, demoCall) }, { safety: REJECT, subject: "51 calls (more than 50)" }) });

export const SCENARIOS = S;
export const scenarioById = id => S.find(s => s.id === String(id).toUpperCase());

/** Keys the page must read so every builder sees the live value. */
export const extraKeysToRead = () => [
  L.LSP17_DEMO_KEY,
  L.DATA_KEYS.LSP1UniversalReceiverDelegate,
  L.LSP1_TYPED_DEMO_KEY,
  // K01's default LSP7 token
  LSP5_FIRST_KEY,
  // K06 re-sets the profile's current LSP3Profile
  LSP3_KEY,
];

// ---------------------------------------------------------------------------
// Safety verification (generic, independent of the scenario's own claim)
// ---------------------------------------------------------------------------

/**
 * A transaction is safe to sign when it is a setData/setDataBatch that only
 * writes LSP6 keys, only touches disposable controllers' mapping keys, keeps
 * every non-disposable controller listed and unchanged, and leaves the array
 * consistent.
 */
export function verifySafe(ctx, built) {
  if (built.call === "executeBatch" || built.call === "batchCalls") return verifyBatchSafe(ctx, built);
  const reasons = [];
  if (built.call !== "setData" && built.call !== "setDataBatch") reasons.push(`${built.call} is not a setData call`);
  for (const w of built.writes ?? []) {
    const c = L.classifyKey(w.key);
    if (c.type === "other") reasons.push(`writes non-LSP6 key ${w.key}`);
    if (c.address && !L.DISPOSABLES.includes(c.address)) reasons.push(`writes ${c.type} of non-disposable ${c.address}`);
  }
  const after = L.applyWrites(ctx.kv, built.writes ?? []);
  const pre = L.listControllers(ctx.kv, L.DISPOSABLES);
  const post = L.listControllers(after, L.DISPOSABLES);
  const nonDisp = list => list.controllers.filter(c => c.address && !L.DISPOSABLES.includes(c.address));
  const fp = c => `${c.address}|${c.listed}|${c.permissionsRaw}|${c.allowedCallsRaw}|${c.allowedDataRaw}`;
  const a = nonDisp(pre).map(fp).sort().join(";");
  const b = nonDisp(post).map(fp).sort().join(";");
  if (a !== b) reasons.push("a non-disposable controller's listing or keys change");
  const problems = L.consistencyProblems(after, L.DISPOSABLES).filter(p => p.code.startsWith("array"));
  const preProblems = L.consistencyProblems(ctx.kv, L.DISPOSABLES).filter(p => p.code.startsWith("array"));
  if (problems.length > preProblems.length) reasons.push(`array becomes inconsistent: ${problems.map(p => p.message).join("; ")}`);
  return { safe: reasons.length === 0, reasons };
}

/**
 * A batch is safe to sign on Testnet when every call is a tiny LYX transfer or
 * a 1-unit LSP7 transfer to the batch recipient, or a call to the throwaway
 * target contract, and it writes no data.
 */
function verifyBatchSafe(ctx, built) {
  const reasons = [];
  if (!ctx.testnet) reasons.push(ctx.mainnet ? "LUKSO Mainnet: a batch is never SAFE there (it may move real value)" : "not LUKSO Testnet: a batch is SAFE only there");
  const calls = built.call === "executeBatch" ? built.calls : built.entries.map(e => (e.kind === "execute" ? e.call : null));
  if (calls.length > 50) reasons.push("more than 50 calls");
  for (const [i, c] of calls.entries()) {
    if (!c) {
      reasons.push(`entry ${i + 1} writes data`);
      continue;
    }
    const tiny = c.op === 0 && L.sameAddress(c.to, L.BATCH_RECIPIENT) && c.value <= L.TINY_LYX && c.data === "0x";
    const lsp7 =
      c.op === 0 && c.value === 0n && ctx.lsp7 && L.sameAddress(c.to, ctx.lsp7.address) &&
      L.lc(c.data) === L.lc(L.abiEncodeLsp7Transfer(ctx.upAddress, L.BATCH_RECIPIENT, ctx.lsp7.amount, true)) && ctx.lsp7.amount <= 1000n;
    const noop = c.op === 0 && c.value === 0n && L.sameAddress(c.to, A.targetContract.address);
    if (!tiny && !lsp7 && !noop) reasons.push(`call ${i + 1} is not a tiny transfer to the batch recipient or a no-op call`);
  }
  if ((built.writes ?? []).length) reasons.push("writes profile data");
  return { safe: reasons.length === 0, reasons };
}

/**
 * Builds a scenario against ctx and adds calldata + the tx request. A
 * scenario that claims SAFE but fails verifySafe is downgraded to REJECT.
 */
export function buildScenario(scenario, ctx) {
  let built;
  try {
    built = scenario.build(ctx);
  } catch (e) {
    return { available: false, reason: `build error: ${e.message}` };
  }
  if (!built.available) return built;
  if (built.mainnetNote) built.notes.push(built.mainnetNote);
  if (built.safety === SAFE) {
    const v = verifySafe(ctx, built);
    if (!v.safe) {
      built.safety = REJECT;
      built.downgraded = v.reasons;
      built.notes.push(`Downgraded to REJECT ONLY: ${v.reasons.join("; ")}`);
    }
  }
  built.tx = L.buildTxRequest(ctx.upAddress, built);
  return built;
}
