#!/usr/bin/env node
// Self-check for the playground:
//
//   npm install && npm run check
//
// 1. Verifies the constants copied into lsp6.js against @lukso/lsp6-contracts,
//    @lukso/lsp-smart-contracts, @erc725/erc725.js and ethers.
// (after 6.) Checks the generic permission editor (editor.js: bits, presets,
//    value parsing, request builder) and the LUKSO Mainnet rules (K01/K03
//    never SAFE there) without any network.
// 2. Builds EVERY scenario against several mocked profile states (the two
//    real controllers of the test profile, plus states with the disposable
//    controllers present), ABI-decodes the calldata with ethers and verifies
//    every key/value against the LSP6 rules, the expected end state
//    (computed here independently with the package constants), array
//    consistency and the SAFE/REJECT classification.
// Prints a table and exits non-zero on any failure.

import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ethers } from "ethers";
import { ERC725, getSchema } from "@erc725/erc725.js";
import * as PKG6 from "@lukso/lsp6-contracts";
import { INTERFACE_IDS as PKG_IIDS, LSP1_TYPE_IDS as PKG_LSP1, ERC725YDataKeys as PKG_KEYS } from "@lukso/lsp-smart-contracts";
import * as L from "./lsp6.js";
import * as C from "./catalog.js";
import * as E from "./editor.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const failures = [];
let checks = 0;
const ok = (cond, msg) => {
  checks++;
  if (!cond) failures.push(msg);
  return !!cond;
};
const json = v => JSON.stringify(v, (_, x) => (typeof x === "bigint" ? `0x${x.toString(16)}n` : x));
const eq = (a, b, msg) => ok(json(a) === json(b), `${msg}: got ${json(a)}, expected ${json(b)}`);
const lc = s => String(s).toLowerCase();

// ---------------------------------------------------------------------------
// 1. Constants
// ---------------------------------------------------------------------------

eq(Object.keys(L.PERMISSIONS), Object.keys(PKG6.PERMISSIONS), "PERMISSIONS names/order");
eq(L.PERMISSIONS, PKG6.PERMISSIONS, "PERMISSIONS values");
eq(Object.keys(L.PERMISSIONS).length, 23, "23 permissions");
eq(L.PERMISSIONS.CHANGEOWNER.slice(-1), "1", "CHANGEOWNER = 0x1");
eq(BigInt(L.PERMISSIONS.EXECUTE_RELAY_CALL), 0x400000n, "EXECUTE_RELAY_CALL = 0x400000");
eq(L.CALLTYPE, PKG6.CALLTYPE, "CALLTYPE");
eq(L.LSP6DataKeys, PKG6.LSP6DataKeys, "LSP6DataKeys");
eq(L.ALL_PERMISSIONS, PKG6.ALL_PERMISSIONS, "ALL_PERMISSIONS");
eq(L.INTERFACE_ID_LSP6, PKG6.INTERFACE_ID_LSP6, "INTERFACE_ID_LSP6");
eq(L.ALL_23_BITS, Object.values(PKG6.PERMISSIONS).reduce((a, v) => a | BigInt(v), 0n), "ALL_23_BITS");
for (const k of Object.keys(L.INTERFACE_IDS)) eq(L.INTERFACE_IDS[k], PKG_IIDS[k], `INTERFACE_IDS.${k}`);
for (const k of Object.keys(L.LSP1_TYPE_IDS)) eq(L.LSP1_TYPE_IDS[k], PKG_LSP1[k], `LSP1_TYPE_IDS.${k}`);
eq(L.DATA_KEYS.LSP3Profile, PKG_KEYS.LSP3.LSP3Profile, "LSP3Profile key");
eq(L.DATA_KEYS["LSP5ReceivedAssets[]"], PKG_KEYS.LSP5["LSP5ReceivedAssets[]"], "LSP5ReceivedAssets[]");
eq(L.DATA_KEYS.LSP5ReceivedAssetsMap, PKG_KEYS.LSP5.LSP5ReceivedAssetsMap, "LSP5ReceivedAssetsMap");
eq(L.DATA_KEYS["LSP12IssuedAssets[]"], PKG_KEYS.LSP12["LSP12IssuedAssets[]"], "LSP12IssuedAssets[]");
eq(L.DATA_KEYS.LSP17ExtensionPrefix, PKG_KEYS.LSP17.LSP17ExtensionPrefix, "LSP17ExtensionPrefix");
eq(L.DATA_KEYS.LSP1UniversalReceiverDelegate, PKG_KEYS.LSP1.LSP1UniversalReceiverDelegate, "LSP1UniversalReceiverDelegate");
eq(L.DATA_KEYS.LSP1UniversalReceiverDelegatePrefix, PKG_KEYS.LSP1.LSP1UniversalReceiverDelegatePrefix, "LSP1UniversalReceiverDelegatePrefix");
for (const [sig, sel] of Object.entries(L.SELECTORS)) eq(sel, ethers.id(sig).slice(0, 10), `selector ${sig}`);
for (const [name, { seed, address }] of Object.entries(L.DEMO_ADDRESSES)) {
  eq(address, lc("0x" + ethers.keccak256(ethers.toUtf8Bytes(seed)).slice(-40)), `demo address ${name}`);
}
eq(L.ARRAY_LENGTH_KEY, ethers.keccak256(ethers.toUtf8Bytes("AddressPermissions[]")), "AddressPermissions[] = keccak");
// Named bits beyond the LSP6 package (ERC4337_PERMISSION) vs erc725.js.
{
  const erc725Names = Object.keys(ERC725.decodePermissions(ethers.ZeroHash)).filter(n => n !== "ALL_PERMISSIONS");
  eq(L.NAMED_PERMISSION_NAMES, erc725Names, "NAMED_PERMISSIONS names/order = erc725.js permissions");
  for (const [name, value] of Object.entries(L.NAMED_PERMISSIONS)) eq(value, lc(ERC725.encodePermissions({ [name]: true })), `${name} vs erc725.js`);
  eq(L.EXTRA_PERMISSIONS.ERC4337_PERMISSION, lc(ERC725.encodePermissions({ ERC4337_PERMISSION: true })), "ERC4337_PERMISSION = 0x800000 (erc725.js)");
  eq(Object.keys(L.NAMED_PERMISSIONS).filter(n => !(n in PKG6.PERMISSIONS)), ["ERC4337_PERMISSION"], "only ERC4337_PERMISSION is added to the LSP6 package's bits");
}
eq(L.networkOf("0x2a")?.decimal, 42, "networkOf(0x2a)");
eq(L.networkOf("0x1069")?.decimal, 4201, "networkOf(0x1069)");
eq(L.MAINNET_CHAIN_ID, ethers.toQuantity(42), "MAINNET_CHAIN_ID = 42");
eq(L.TESTNET_CHAIN_ID, ethers.toQuantity(4201), "TESTNET_CHAIN_ID = 4201");

// Key builders vs erc725.js
const C0 = "0x7870c5b8bc9572a8001c3f96f7ff59961b23500d";
const C1 = "0x19ae863f312bb0895a2cfd80437bd3fac3546f09";
eq(L.permissionsKey(C0), lc(ERC725.encodeKeyName("AddressPermissions:Permissions:<address>", [C0])), "permissionsKey vs erc725");
eq(L.allowedCallsKey(C0), lc(ERC725.encodeKeyName("AddressPermissions:AllowedCalls:<address>", [C0])), "allowedCallsKey vs erc725");
eq(L.allowedDataKey(C0), lc(ERC725.encodeKeyName("AddressPermissions:AllowedERC725YDataKeys:<address>", [C0])), "allowedDataKey vs erc725");
eq(L.lsp17ExtensionKey("0xf237300f"), lc(ERC725.encodeKeyName("LSP17Extension:<bytes4>", ["0xf237300f"])), "LSP17Extension key vs erc725");
eq(L.LSP1_TYPED_DEMO_KEY, lc(ERC725.encodeKeyName("LSP1UniversalReceiverDelegate:<bytes32>", [PKG_LSP1.LSP7Tokens_RecipientNotification])), "LSP1 typed key vs erc725");
for (const i of [0, 1, 2, 255, 65536]) {
  eq(L.arrayIndexKey(i), lc(ethers.concat([PKG6.LSP6DataKeys["AddressPermissions[]"].index, ethers.toBeHex(i, 16)])), `arrayIndexKey(${i})`);
  ok(getSchema(L.arrayIndexKey(i))?.name === "AddressPermissions[]", `erc725 recognises arrayIndexKey(${i})`);
}
// getDataBatch return decoder round trip
{
  const vals = ["0x", "0x01", "0x" + "ab".repeat(33), "0x" + "cd".repeat(20)];
  const enc = ethers.AbiCoder.defaultAbiCoder().encode(["bytes[]"], [vals]);
  eq(L.abiDecodeBytesArray(enc), vals, "abiDecodeBytesArray round trip");
  const iface = new ethers.Interface(["function getDataBatch(bytes32[])"]);
  eq(L.abiEncodeGetDataBatch([L.ARRAY_LENGTH_KEY, L.permissionsKey(C0)]), iface.encodeFunctionData("getDataBatch", [[L.ARRAY_LENGTH_KEY, L.permissionsKey(C0)]]), "abiEncodeGetDataBatch vs ethers");
}
const constantChecks = checks;

// ---------------------------------------------------------------------------
// 2. Fixtures (built here with ethers + package constants, not lsp6.js)
// ---------------------------------------------------------------------------

const UP = L.TEST_PROFILE.address;
const D1 = L.DISPOSABLE_1;
const D2 = L.DISPOSABLE_2;
const TC = L.DEMO_ADDRESSES.targetContract.address;
const RCPT = L.DEMO_ADDRESSES.recipient.address;
const DELEG = L.DEMO_ADDRESSES.delegate.address;
const EXT = L.DEMO_ADDRESSES.extension.address;
const URD = L.DEMO_ADDRESSES.urd.address;
const ANY_ADDR = "0x" + "ff".repeat(20);
const ANY4 = "0xffffffff";
const P = (...names) => names.reduce((a, n) => a | BigInt(PKG6.PERMISSIONS[n]), 0n);
const PNAMES = Object.keys(PKG6.PERMISSIONS);
const ALL23 = Object.values(PKG6.PERMISSIONS).reduce((a, v) => a | BigInt(v), 0n);
const permHex = b => ethers.zeroPadValue(ethers.toBeHex(b), 32);
const K = {
  len: PKG6.LSP6DataKeys["AddressPermissions[]"].length,
  idx: i => lc(ethers.concat([PKG6.LSP6DataKeys["AddressPermissions[]"].index, ethers.toBeHex(i, 16)])),
  perm: a => lc(ethers.concat([PKG6.LSP6DataKeys["AddressPermissions:Permissions"], a])),
  calls: a => lc(ethers.concat([PKG6.LSP6DataKeys["AddressPermissions:AllowedCalls"], a])),
  data: a => lc(ethers.concat([PKG6.LSP6DataKeys["AddressPermissions:AllowedERC725YDataKeys"], a])),
  lsp17: lc(ERC725.encodeKeyName("LSP17Extension:<bytes4>", ["0xf237300f"])),
  urd: lc(PKG_KEYS.LSP1.LSP1UniversalReceiverDelegate),
  urdTyped: lc(ERC725.encodeKeyName("LSP1UniversalReceiverDelegate:<bytes32>", [PKG_LSP1.LSP7Tokens_RecipientNotification])),
};
const cbaEntry = b => ethers.concat([ethers.toBeHex(ethers.dataLength(b), 2), b]);
const cba = items => (items.length ? lc(ethers.hexlify(ethers.concat(items.map(cbaEntry)))) : "0x");
const call = (ct, addr = ANY_ADDR, iface = ANY4, sel = ANY4) => ethers.concat([ethers.toBeHex(ct, 4), addr, iface, sel]);
const CT = { VALUE: 1, CALL: 2, STATICCALL: 4, DELEGATECALL: 8 };
const SEL_LSP7 = ethers.id("transfer(address,address,uint256,bool,bytes)").slice(0, 10);
const SEL_LSP8 = ethers.id("transfer(address,address,bytes32,bool,bytes)").slice(0, 10);
const IID_LSP7 = PKG_IIDS.LSP7DigitalAsset;
const IID_LSP8 = PKG_IIDS.LSP8IdentifiableDigitalAsset;
const KEY_LSP3 = lc(PKG_KEYS.LSP3.LSP3Profile);
const KEY_LSP5MAP = lc(PKG_KEYS.LSP5.LSP5ReceivedAssetsMap);
const KEY_LSP5IDX = lc(PKG_KEYS.LSP5["LSP5ReceivedAssets[]"].index);
const KEY_LSP12IDX = lc(PKG_KEYS.LSP12["LSP12IssuedAssets[]"].index);

const A06_CALLS = cba([call(CT.CALL, TC), call(CT.VALUE, RCPT)]);
const A06_DATA = cba([KEY_LSP3, KEY_LSP12IDX]);

/** fx = { listed: [addr], perms: {addr: bigint}, calls: {addr: hex}, data: {addr: hex}, other: {key: hex} } */
function makeFixture(name, fx) {
  const kv = {};
  kv[lc(K.len)] = lc(ethers.toBeHex(fx.listed.length, 16));
  fx.listed.forEach((a, i) => (kv[K.idx(i)] = a));
  for (const a of new Set([...fx.listed, D1, D2, ...Object.keys(fx.perms)])) {
    kv[K.perm(a)] = fx.perms[a] ? lc(permHex(fx.perms[a])) : "0x";
    kv[K.calls(a)] = fx.calls?.[a] ?? "0x";
    kv[K.data(a)] = fx.data?.[a] ?? "0x";
  }
  for (const k of [K.lsp17, K.urd, K.urdTyped]) kv[k] = fx.other?.[k] ?? "0x";
  return { name, fx: { calls: {}, data: {}, other: {}, ...fx }, kv };
}

const C0_PERMS = P("SUPER_SETDATA", "SETDATA", "DECRYPT", "SIGN");
const C1_PERMS = P("ADDCONTROLLER", "EDITPERMISSIONS", "SUPER_TRANSFERVALUE", "TRANSFERVALUE", "SUPER_CALL", "CALL", "SUPER_STATICCALL",
  "STATICCALL", "DEPLOY", "SUPER_SETDATA", "SETDATA", "ENCRYPT", "DECRYPT", "SIGN", "EXECUTE_RELAY_CALL");
const BASE = { listed: [C0, C1], perms: { [C0]: C0_PERMS, [C1]: C1_PERMS } };

const FIXTURES = [
  makeFixture("base", BASE),
  makeFixture("d1", { listed: [C0, C1, D1], perms: { ...BASE.perms, [D1]: P("SIGN") } }),
  makeFixture("full", {
    listed: [C0, C1, D1, D2],
    perms: { ...BASE.perms, [D1]: P("CALL", "SETDATA", "SIGN"), [D2]: P("SETDATA", "SIGN") },
    calls: { [D1]: A06_CALLS },
    data: { [D1]: A06_DATA },
    other: { [K.lsp17]: EXT, [K.urd]: URD },
  }),
  makeFixture("unlisted", { listed: [C0, C1], perms: { ...BASE.perms, [D1]: P("SIGN") } }),
  makeFixture("d2only", { listed: [C0, C1, D2], perms: { ...BASE.perms, [D2]: P("SETDATA", "SIGN") } }),
];

// The fixture really is the test profile's state as read on 2026-12-06.
eq(PNAMES.filter(n => C1_PERMS & BigInt(PKG6.PERMISSIONS[n])).length, 15, "index 1 fixture has 15 permissions");

// ---------------------------------------------------------------------------
// 3. Independent expectations per scenario
// ---------------------------------------------------------------------------

const U = { unavailable: true };
const has = (fx, a) => fx.listed.includes(a) || (fx.perms[a] ?? 0n) !== 0n;
const listed = (fx, a) => fx.listed.includes(a);
const perm = (fx, a) => fx.perms[a] ?? 0n;
const T = C0; // default target
const dyn = fx => (has(fx, D1) ? { a: D1, safety: C.SAFE } : { a: T, safety: C.REJECT });
const cleared = { perms: "0x", calls: "0x", data: "0x" };
const removal = (fx, a, extra = {}) => ({
  call: "setDataBatch",
  changes: { [a]: cleared },
  listedRemove: [a],
  firstKey: extra.arrayFirst ? undefined : K.perm(a),
  firstKeyIsArray: !!extra.arrayFirst,
  // LSP6: clear AllowedCalls/AllowedData only if they are set.
  forbid: [!fx.calls[a] && K.calls(a), !fx.data[a] && K.data(a)].filter(Boolean),
  ...extra,
});
const grant = (fx, bits) => ({ call: "setData", safety: C.REJECT, changes: { [T]: { perms: perm(fx, T) | bits } }, noop: (perm(fx, T) | bits) === perm(fx, T) });
const setT = (fx, next) => ({ call: "setData", safety: C.REJECT, changes: { [T]: { perms: next } } });
const toggle = (v, n) => v ^ P(n);

const EXPECT = {
  A01: fx => (has(fx, D1) ? U : { call: "setDataBatch", safety: C.SAFE, changes: { [D1]: { perms: P("SIGN") } }, listedAdd: [D1] }),
  A02: fx => (has(fx, D1) ? U : { call: "setDataBatch", safety: C.SAFE, changes: { [D1]: { perms: P("SUPER_SETDATA", "SETDATA", "SIGN", "EXECUTE_RELAY_CALL") } }, listedAdd: [D1] }),
  A03: fx => (has(fx, D1) ? U : { call: "setDataBatch", safety: C.SAFE, changes: { [D1]: { perms: ALL23 } }, listedAdd: [D1] }),
  A04: fx => (has(fx, D1) ? U : { call: "setDataBatch", safety: C.SAFE, changes: { [D1]: { perms: P("CALL"), calls: cba([call(CT.CALL, TC, ANY4, SEL_LSP7)]) } }, listedAdd: [D1] }),
  A05: fx => (has(fx, D1) ? U : { call: "setDataBatch", safety: C.SAFE, changes: { [D1]: { perms: P("SETDATA"), data: cba([KEY_LSP3, KEY_LSP5MAP]) } }, listedAdd: [D1] }),
  A06: fx => (has(fx, D1) ? U : { call: "setDataBatch", safety: C.SAFE, changes: { [D1]: { perms: P("CALL", "SETDATA", "SIGN"), calls: A06_CALLS, data: A06_DATA } }, listedAdd: [D1] }),
  A07: fx => (has(fx, D1) || has(fx, D2) ? U : { call: "setDataBatch", safety: C.SAFE, changes: { [D1]: { perms: P("SIGN") }, [D2]: { perms: P("SETDATA", "SIGN") } }, listedAdd: [D1, D2] }),
  A08: fx => (has(fx, D1) ? U : { call: "setDataBatch", safety: C.SAFE, changes: { [D1]: { perms: BigInt(PKG6.ALL_PERMISSIONS) } }, listedAdd: [D1] }),
  A09: fx => (has(fx, D1) ? U : { call: "setData", safety: C.SAFE, changes: { [D1]: { perms: P("SIGN") } }, problems: ["unlisted-with-permissions"] }),

  B01: fx => (!listed(fx, D1) ? U : { safety: C.SAFE, ...removal(fx, D1) }),
  B02: fx => {
    const d = [D1, D2].find(a => listed(fx, a) && (fx.calls[a] || fx.data[a]));
    return d ? { safety: C.SAFE, ...removal(fx, d) } : U;
  },
  B03: fx => ({ safety: C.REJECT, ...removal(fx, T) }),
  B04: fx => ({ call: "setData", safety: C.REJECT, changes: { [T]: { perms: "0x" } },
    problems: ["listed-without-permissions", ...(fx.calls[T] || fx.data[T] ? ["orphan-restrictions"] : [])] }),
  B05: fx => (!listed(fx, D1) ? U : { safety: C.SAFE, ...removal(fx, D1, { arrayFirst: true }) }),
  B07: fx => (!listed(fx, D2) ? U : { safety: C.SAFE, ...removal(fx, D2) }),
  B06: fx => (!has(fx, D1) || listed(fx, D1) ? U : {
    call: fx.calls[D1] || fx.data[D1] ? "setDataBatch" : "setData", safety: C.SAFE, changes: { [D1]: cleared },
    forbid: [!fx.calls[D1] && K.calls(D1), !fx.data[D1] && K.data(D1)].filter(Boolean),
  }),

  D01: fx => {
    const n = PNAMES.find(x => (perm(fx, T) & P(x)) && !x.startsWith("SUPER_"));
    return n ? setT(fx, perm(fx, T) & ~P(n)) : U;
  },
  D02: fx => {
    const n = PNAMES.find(x => (perm(fx, T) & P(x)) && x.startsWith("SUPER_"));
    return n ? setT(fx, perm(fx, T) & ~P(n)) : U;
  },
  D03: () => setT(null, P("SIGN")),
  D04: fx => {
    const old = perm(fx, T);
    const held = PNAMES.filter(x => old & P(x));
    const gain = ["ENCRYPT", "STATICCALL", "EXECUTE_RELAY_CALL", "DEPLOY", "TRANSFERVALUE", "CALL"].filter(x => !(old & P(x))).slice(0, 2);
    return setT(fx, (old & ~P(...held.slice(0, 2))) | P(...gain));
  },
  D05: () => setT(null, ALL23),

  G01: fx => {
    const s = dyn(fx);
    return { call: "setDataBatch", safety: s.safety, changes: { [s.a]: { perms: perm(fx, s.a) | P("CALL", "SETDATA"), calls: cba([call(CT.CALL, TC, ANY4, SEL_LSP7)]), data: cba([KEY_LSP3]) } } };
  },
  G02: fx => {
    let pair;
    let safety = C.REJECT;
    if (has(fx, D1) && has(fx, D2)) {
      pair = [D1, D2];
      safety = C.SAFE;
    } else pair = [T, has(fx, D1) ? D1 : fx.listed.find(a => a !== T && a !== D1 && a !== D2)];
    return { call: "setDataBatch", safety, changes: Object.fromEntries(pair.map(a => [a, { perms: toggle(perm(fx, a), "ENCRYPT") }])) };
  },
  G03: fx => {
    if (has(fx, D2)) return U;
    const removed = listed(fx, D1) ? D1 : T;
    const r = removal(fx, removed);
    return { ...r, safety: removed === D1 ? C.SAFE : C.REJECT, changes: { ...r.changes, [D2]: { perms: P("SIGN") } }, listedAdd: [D2] };
  },
  G04: fx => {
    const s = dyn(fx);
    return { call: "setData", safety: s.safety, changes: { [s.a]: { perms: toggle(perm(fx, s.a), "STATICCALL") } } };
  },
  G05: fx => {
    const s = dyn(fx);
    return { call: "setDataBatch", safety: s.safety, changes: { [s.a]: { perms: toggle(perm(fx, s.a), "STATICCALL") } }, writeCount: 1 };
  },
  G06: fx => ({ call: "setDataBatch", safety: C.REJECT, changes: { [T]: { perms: perm(fx, T) | P("SIGN") } }, other: { [K.lsp17]: EXT } }),

  H01: fx => grant(fx, P("SUPER_DELEGATECALL")),
  H02: fx => grant(fx, P("CHANGEOWNER", "ADDCONTROLLER", "EDITPERMISSIONS")),
  H03: fx => grant(fx, P("REENTRANCY")),
  H04: fx => {
    const a = fx.listed[1];
    const old = perm(fx, a);
    const mask = P("ADDCONTROLLER", "EDITPERMISSIONS");
    const next = old & mask ? old & ~mask : old & P("SIGN") ? old & ~P("SIGN") : old | P("SIGN");
    return { call: "setData", safety: C.REJECT, changes: { [a]: { perms: next } } };
  },
  H05: fx => ({ safety: C.REJECT, ...removal(fx, fx.listed[1]) }),
  H06: () => ({ call: "setData", safety: C.REJECT, changes: { [T]: { calls: lc("0x001c" + "00000002" + TC.slice(2) + "ffffffff") } }, malformed: ["allowedCalls"] }),
  H07: () => ({ call: "transferOwnership", safety: C.REJECT, newOwner: D1, changes: {} }),
  H08: () => ({ call: "setData", safety: C.REJECT, changes: { [T]: { calls: lc("0x0020" + "00000002" + TC.slice(2, 14)) } }, malformed: ["allowedCalls"] }),
  H09: () => ({ call: "setData", safety: C.REJECT, changes: { [T]: { data: lc("0x0021" + KEY_LSP3.slice(2) + "00") } }, malformed: ["allowedData"] }),
  H10: () => ({ call: "setData", safety: C.REJECT, changes: { [T]: { perms: "0x0400" } }, malformed: ["permissions"] }),
  H11: () => ({ call: "renounceOwnership", safety: C.REJECT, changes: {} }),

  I01: () => ({ call: "setData", safety: C.REJECT, changes: {}, other: { [K.lsp17]: EXT } }),
  I02: () => ({ call: "setData", safety: C.REJECT, changes: {}, other: { [K.lsp17]: DELEG } }),
  I03: () => ({ call: "setData", safety: C.REJECT, changes: {}, other: { [K.urd]: URD } }),
  I04: () => ({ call: "setData", safety: C.REJECT, changes: {}, other: { [K.urdTyped]: URD } }),
  I05: () => ({ call: "setData", safety: C.REJECT, changes: {}, other: { [K.lsp17]: "0x" } }),
};
PNAMES.forEach((n, i) => (EXPECT[`C${String(i + 1).padStart(2, "0")}`] = fx => grant(fx, P(n))));
const E_CALLS = {
  E01: [call(CT.CALL, TC)],
  E02: [call(CT.CALL, TC, ANY4, SEL_LSP7)],
  E03: [call(CT.CALL, ANY_ADDR, IID_LSP7)],
  E04: [call(CT.VALUE, RCPT)],
  E05: [call(CT.STATICCALL, TC)],
  E06: [call(CT.DELEGATECALL, DELEG)],
  E07: [call(CT.VALUE | CT.CALL, TC)],
  E08: [call(CT.CALL, TC, ANY4, SEL_LSP7), call(CT.CALL, ANY_ADDR, IID_LSP8, SEL_LSP8), call(CT.VALUE, RCPT)],
  E09: [call(0xf)],
  E10: [],
};
for (const [id, items] of Object.entries(E_CALLS)) {
  EXPECT[id] = fx => {
    const s = dyn(fx);
    return { call: "setData", safety: s.safety, changes: { [s.a]: { calls: cba(items) } } };
  };
}
// K: batches. Every call is checked again below with ethers.
const BATCH_RCPT = "0x8d667ea82fd5dcaedcd2f206f4bd6c7677a4fc67";
const TINY = 10n ** 14n;
const LSP7_T = "0x" + "77".repeat(20);
const SEL_DEMO = ethers.id("controllerTxDemo()").slice(0, 10);
const LSP7_IFACE = new ethers.Interface(["function transfer(address from, address to, uint256 amount, bool force, bytes data)"]);
const tinyCall = { op: 0n, to: BATCH_RCPT, value: TINY, data: "0x" };
const demoCall = { op: 0n, to: TC, value: 0n, data: SEL_DEMO };
const smallCall = { op: 0n, to: BATCH_RCPT, value: 10n ** 16n, data: "0x" };
const LSP26 = "0xf01103e5a9909fc0dbe8166da7085e0285daddca";
const followCall = { op: 0n, to: LSP26, value: 0n, data: lc(new ethers.Interface(["function follow(address addr)"]).encodeFunctionData("follow", [BATCH_RCPT])) };
// The test profile's real LSP3Profile (a VerifiableURI), re-set by K06.
const LSP3_VALUE = "0x00006f357c6a00201dee7beed8a40f109fa48ada06e0ee92603fed51d562202fa8365695bcaea4a2697066733a2f2f516d5157566e3234474a717776567733766d4e3644344662546b78593965395254377461314d4b617a7847356a36";
const lsp7Call = { op: 0n, to: LSP7_T, value: 0n, data: lc(LSP7_IFACE.encodeFunctionData("transfer", [UP, BATCH_RCPT, 1n, true, "0x"])) };
const addFirstFree = fx => {
  const a = !has(fx, D1) ? D1 : !has(fx, D2) ? D2 : null;
  return a && { a, listedAdd: [a], changes: { [a]: { perms: P("CALL") } } };
};
Object.assign(EXPECT, {
  K01: () => ({ call: "executeBatch", safety: C.SAFE, calls: [tinyCall, lsp7Call, demoCall] }),
  K03: () => ({ call: "batchCalls", safety: C.SAFE, entries: [{ execute: tinyCall }, { execute: tinyCall }] }),
  K04: fx => {
    const add = addFirstFree(fx);
    return add ? { call: "batchCalls", safety: C.REJECT, entries: [{ execute: tinyCall }, { setDataBatch: add }] } : U;
  },
  K08: () => ({ call: "executeBatch", safety: C.REJECT, calls: Array(51).fill(demoCall) }),
  K05: () => ({ call: "executeBatch", safety: C.REJECT, calls: [smallCall, followCall, demoCall] }),
  K06: fx => {
    const a = !has(fx, D1) ? D1 : !has(fx, D2) ? D2 : null;
    return a
      ? { call: "batchCalls", safety: C.REJECT, entries: [{ execute: smallCall }, { setData: { key: KEY_LSP3, value: LSP3_VALUE } }, { setDataBatch: { a, listedAdd: [a], changes: { [a]: { perms: P("SIGN") } }, perm: P("SIGN") } }] }
      : U;
  },
});

const F_DATA = { F01: [KEY_LSP3], F02: [KEY_LSP5IDX], F03: [KEY_LSP3, KEY_LSP5MAP, KEY_LSP12IDX], F04: [] };
for (const [id, items] of Object.entries(F_DATA)) {
  EXPECT[id] = fx => {
    const s = dyn(fx);
    return { call: "setData", safety: s.safety, changes: { [s.a]: { data: cba(items) } } };
  };
}

// ---------------------------------------------------------------------------
// 4. Verification of one built scenario
// ---------------------------------------------------------------------------

const UP_IFACE = new ethers.Interface([
  "function setData(bytes32,bytes)",
  "function setDataBatch(bytes32[],bytes[])",
  "function transferOwnership(address)",
  "function renounceOwnership()",
]);
const isDisp = a => a === D1 || a === D2;

/** LSP6 format rules for one write; returns violation tags. */
function writeViolations(key, value) {
  const v = [];
  const k = lc(key);
  const len = ethers.dataLength(value);
  const pre = p => k.length === 66 && k.startsWith(lc(p));
  if (k === lc(K.len)) {
    if (len !== 16) v.push("arrayLength");
  } else if (pre(PKG6.LSP6DataKeys["AddressPermissions[]"].index)) {
    if (!(len === 0 || len === 20)) v.push("arrayIndex");
  } else if (pre(PKG6.LSP6DataKeys["AddressPermissions:Permissions"])) {
    if (!(len === 0 || len === 32)) v.push("permissions");
  } else if (pre(PKG6.LSP6DataKeys["AddressPermissions:AllowedCalls"])) {
    // CompactBytesArray of 0x0020 + 32-byte entries; call types within the 4 known bits.
    const hex = value.slice(2);
    if (hex.length % 68 !== 0) v.push("allowedCalls");
    else {
      for (let o = 0; o < hex.length; o += 68) {
        const ct = parseInt(hex.slice(o + 4, o + 12), 16);
        if (hex.slice(o, o + 4) !== "0020" || ct === 0 || (ct & ~0xf) !== 0) v.push("allowedCalls");
      }
      if (len > 0) {
        // Cross-check with erc725.js
        const d = ERC725.decodeData([{ keyName: k, value }], [getSchema(k)])[0].value;
        const ours = L.decodeAllowedCalls(value);
        ok(!ours.error && d.length === ours.entries.length && d.every((e, i) => lc(e[1]) === ours.entries[i].address && e[2] === ours.entries[i].interfaceId && e[3] === ours.entries[i].selector),
          `erc725.js and lsp6.js decode AllowedCalls ${value} identically`);
      }
    }
  } else if (pre(PKG6.LSP6DataKeys["AddressPermissions:AllowedERC725YDataKeys"])) {
    const hex = value.slice(2);
    let o = 0;
    let bad = false;
    while (o < hex.length) {
      const n = parseInt(hex.slice(o, o + 4), 16);
      if (Number.isNaN(n) || n < 1 || n > 32 || o + 4 + n * 2 > hex.length) {
        bad = true;
        break;
      }
      o += 4 + n * 2;
    }
    if (bad) v.push("allowedData");
    else if (len > 0) {
      const d = ERC725.decodeData([{ keyName: k, value }], [getSchema(k)])[0].value;
      const ours = L.decodeAllowedDataKeys(value);
      ok(!ours.error && JSON.stringify(d.map(lc)) === JSON.stringify(ours.keys), `erc725.js and lsp6.js decode AllowedData ${value} identically`);
    }
  } else if (!(len === 0 || len === 20)) v.push("otherValue");
  return v;
}

/** Controller view of a kv map, computed here (not with lsp6.js). */
function view(kv) {
  const g = k => (kv[k] && kv[k] !== "0x" ? lc(kv[k]) : "0x");
  const length = g(K.len) === "0x" ? 0 : Number(BigInt(g(K.len)));
  const listedArr = Array.from({ length }, (_, i) => g(K.idx(i)));
  const addrs = new Set([...listedArr.filter(a => a.length === 42), D1, D2, C0, C1]);
  const ctl = {};
  for (const a of addrs) ctl[a] = { perms: g(K.perm(a)), calls: g(K.calls(a)), data: g(K.data(a)) };
  return { length, listed: listedArr, ctl };
}

const BATCH_IFACE = new ethers.Interface([
  "function execute(uint256,address,uint256,bytes)",
  "function executeBatch(uint256[],address[],uint256[],bytes[])",
  "function batchCalls(bytes[])",
  "function setDataBatch(bytes32[],bytes[])",
  "function setData(bytes32,bytes)",
]);
const sameCall = (got, want) =>
  BigInt(got.op) === want.op && lc(got.to) === lc(want.to) && BigInt(got.value) === want.value && lc(got.data) === lc(want.data);

/** A K batch: decoded with ethers, call by call, against the expectation. */
function verifyBatch(s, f, built, exp) {
  const errs = [];
  const check = (cond, msg) => {
    checks++;
    if (!cond) errs.push(msg);
    return !!cond;
  };
  check(built.tx.from === UP && built.tx.to === UP, "tx from/to must be the UP");
  check(Object.keys(built.tx).sort().join() === "data,from,to", "tx has only from/to/data");
  check(built.call === exp.call, `call ${built.call} != expected ${exp.call}`);
  check(built.safety === exp.safety, `safety ${built.safety} != expected ${exp.safety}`);
  let parsed;
  try {
    parsed = BATCH_IFACE.parseTransaction({ data: built.tx.data });
  } catch (e) {
    check(false, `ethers cannot decode calldata: ${e.message}`);
    return errs;
  }
  check(parsed.name === built.call, `calldata decodes as ${parsed.name}`);
  check(lc(BATCH_IFACE.encodeFunctionData(parsed.fragment, parsed.args)) === lc(built.tx.data), "hand-encoded calldata == ethers encoding");
  if (parsed.name === "executeBatch") {
    const [ops, targets, values, datas] = parsed.args;
    check(ops.length === exp.calls.length && targets.length === ops.length && values.length === ops.length && datas.length === ops.length, "executeBatch array lengths");
    exp.calls.forEach((want, i) => check(sameCall({ op: ops[i], to: targets[i], value: values[i], data: datas[i] }, want), `executeBatch call ${i + 1}`));
  }
  let writes = [];
  if (parsed.name === "batchCalls") {
    const [entries] = parsed.args;
    check(entries.length === exp.entries.length, "batchCalls entry count");
    exp.entries.forEach((want, i) => {
      const entry = BATCH_IFACE.parseTransaction({ data: entries[i] });
      if (want.execute) {
        check(entry.name === "execute" && sameCall({ op: entry.args[0], to: entry.args[1], value: entry.args[2], data: entry.args[3] }, want.execute), `batchCalls entry ${i + 1} execute`);
      } else if (want.setData) {
        check(entry.name === "setData" && lc(entry.args[0]) === want.setData.key && lc(entry.args[1]) === lc(want.setData.value), `batchCalls entry ${i + 1} setData`);
        writes.push({ key: lc(entry.args[0]), value: lc(entry.args[1]) });
      } else {
        check(entry.name === "setDataBatch", `batchCalls entry ${i + 1} is setDataBatch`);
        writes.push(...entry.args[0].map((k, j) => ({ key: lc(k), value: lc(entry.args[1][j]) })));
      }
    });
  }
  // Data writes: exactly the expected controller added, nothing else changed.
  const want = exp.entries?.find(e => e.setDataBatch)?.setDataBatch;
  check(JSON.stringify(writes.map(w => [w.key, w.value])) === JSON.stringify((built.writes ?? []).map(w => [w.key, w.value])), "decoded writes == built writes");
  if (want) {
    const after = { ...f.kv };
    for (const w of writes) after[w.key] = w.value;
    // K06 also re-sets the profile's own LSP3Profile: the same value the profile holds.
    const reset = exp.entries.find(e => e.setData)?.setData;
    if (reset) check(lc(makeBatchCtx(f).kv[reset.key] ?? "0x") === lc(reset.value), "setData re-sets the profile's current LSP3Profile value (no change)");
    const pre = view(f.kv);
    const post = view(after);
    check(post.listed.length === pre.listed.length + 1 && post.listed.includes(want.a), `lists ${want.a}`);
    const wantPerm = want.perm ?? P("CALL");
    check(lc(post.ctl[want.a].perms) === lc(permHex(wantPerm)), `new controller has ${want.perm ? "SIGN" : "CALL"} only`);
    for (const a of Object.keys(pre.ctl).filter(a => a !== want.a)) check(JSON.stringify(pre.ctl[a]) === JSON.stringify(post.ctl[a]), `keys of ${a} unchanged`);
    check(writes.every(w => L.classifyKey(w.key).type !== "other" || w.key === KEY_LSP3), "writes LSP6 keys only (apart from the LSP3Profile re-set)");
  } else {
    check(writes.length === 0, "writes no data");
  }
  // Safety, computed independently: only tiny transfers to the batch recipient and no-op calls.
  const calls = parsed.name === "executeBatch" ? exp.calls : exp.entries.map(e => e.execute ?? null);
  const harmless = calls.length <= 50 && calls.every(c => c && ((lc(c.to) === BATCH_RCPT && c.value <= TINY && c.data === "0x") || c === lsp7Call || c === demoCall));
  if (built.safety === C.SAFE) {
    check(harmless, "SAFE batch makes more than tiny transfers and no-op calls");
    check(C.verifySafe(makeBatchCtx(f), built).safe, "catalog verifySafe agrees");
  } else {
    check(!harmless, "REJECT batch only makes tiny transfers and no-op calls (mislabelled)");
    check(!C.verifySafe(makeBatchCtx(f), built).safe, "catalog verifySafe agrees (not safe)");
  }
  return errs;
}

function verifyBuilt(s, f, built, exp) {
  const tag = `${s.id}@${f.name}`;
  const errs = [];
  const check = (cond, msg) => {
    checks++;
    if (!cond) errs.push(msg);
    return !!cond;
  };
  // Transaction shape
  check(built.tx.from === UP && built.tx.to === UP, "tx from/to must be the UP");
  check(Object.keys(built.tx).sort().join() === "data,from,to", "tx has only from/to/data");
  check(built.call === exp.call, `call ${built.call} != expected ${exp.call}`);
  check(built.safety === exp.safety, `safety ${built.safety} != expected ${exp.safety}`);
  check(!built.downgraded, `downgraded: ${built.downgraded}`);
  // Decode calldata with ethers; re-encode with ethers and compare bytes.
  let parsed;
  try {
    parsed = UP_IFACE.parseTransaction({ data: built.tx.data });
  } catch (e) {
    check(false, `ethers cannot decode calldata: ${e.message}`);
    return errs;
  }
  check(parsed.name === built.call, `calldata decodes as ${parsed.name}`);
  check(lc(parsed.selector) === lc(L.SELECTORS[parsed.signature]), "selector");
  check(lc(UP_IFACE.encodeFunctionData(parsed.fragment, parsed.args)) === lc(built.tx.data), "hand-encoded calldata == ethers encoding");
  let writes = [];
  if (parsed.name === "setData") writes = [{ key: lc(parsed.args[0]), value: lc(parsed.args[1]) }];
  if (parsed.name === "setDataBatch") writes = parsed.args[0].map((k, i) => ({ key: lc(k), value: lc(parsed.args[1][i]) }));
  if (parsed.name === "transferOwnership") check(lc(parsed.args[0]) === exp.newOwner, "transferOwnership target");
  check(JSON.stringify(writes.map(w => [w.key, w.value])) === JSON.stringify(built.writes.map(w => [w.key, w.value])), "decoded writes == built writes");
  check(new Set(writes.map(w => w.key)).size === writes.length, "no duplicate keys in one tx");
  if (exp.writeCount !== undefined) check(writes.length === exp.writeCount, `expected ${exp.writeCount} write(s)`);
  if (exp.firstKey) check(writes[0]?.key === exp.firstKey, `first key should be ${exp.firstKey}`);
  if (exp.firstKeyIsArray) check(writes[0]?.key.startsWith(lc(PKG6.LSP6DataKeys["AddressPermissions[]"].index)), "first key should be an AddressPermissions[] key");
  for (const k of exp.forbid ?? []) check(!writes.some(w => w.key === k), `must not write ${k} (not set)`);

  // LSP6 format rules
  const violations = writes.flatMap(w => writeViolations(w.key, w.value));
  check(JSON.stringify([...new Set(violations)].sort()) === JSON.stringify([...(exp.malformed ?? [])].sort()), `format violations ${JSON.stringify(violations)} != expected malformed ${JSON.stringify(exp.malformed ?? [])}`);
  check(JSON.stringify([...(built.malformed ?? [])].sort()) === JSON.stringify([...(exp.malformed ?? [])].sort()), "catalog malformed flags");

  // End state
  const after = { ...f.kv };
  for (const w of writes) after[w.key] = w.value;
  const pre = view(f.kv);
  const post = view(after);
  for (const a of new Set([...Object.keys(pre.ctl), ...Object.keys(post.ctl), ...Object.keys(exp.changes)])) {
    for (const field of ["perms", "calls", "data"]) {
      const want = exp.changes[a]?.[field];
      const wantHex = want === undefined ? pre.ctl[a]?.[field] ?? "0x" : typeof want === "bigint" ? (want === 0n ? "0x" : lc(permHex(want))) : want;
      const got = post.ctl[a]?.[field] ?? "0x";
      // A permissions value of exactly zero written as 32 zero bytes counts as cleared.
      const norm = h => (h !== "0x" && /^0x0+$/.test(h) && h.length === 66 ? "0x" : h);
      check(norm(got) === norm(wantHex), `${field} of ${a}: ${got} != expected ${wantHex}`);
    }
  }
  // Array: listed set, consistency
  const wantListed = new Set([...pre.listed.filter(a => !(exp.listedRemove ?? []).includes(a)), ...(exp.listedAdd ?? [])]);
  check(post.listed.length === wantListed.size && post.listed.every(a => wantListed.has(a)), `listed after ${JSON.stringify(post.listed)} != expected ${JSON.stringify([...wantListed])}`);
  check(new Set(post.listed).size === post.listed.length, "no duplicate array entries");
  check(post.listed.every(a => a.length === 42), "no holes in AddressPermissions[]");
  for (const w of writes) {
    const k = w.key;
    if (k.startsWith(lc(PKG6.LSP6DataKeys["AddressPermissions[]"].index)) && k !== lc(K.len)) {
      const i = Number(BigInt("0x" + k.slice(34)));
      if (i >= post.length) check(w.value === "0x", `index ${i} beyond length must be cleared`);
      else check(w.value.length === 42, `index ${i} must hold an address`);
    }
  }
  // Order kept for listed controllers other than the removed one (only the last entry moves).
  // Problems (lsp6.js consistency checker) that the scenario introduces must be exactly the expected ones.
  const problemSet = kv => new Set(L.consistencyProblems(kv, L.DISPOSABLES).map(p => `${p.code}|${p.message}`));
  const before = problemSet(f.kv);
  const introduced = [...problemSet(after)].filter(p => !before.has(p)).map(p => p.split("|")[0]);
  check(JSON.stringify([...new Set(introduced)].sort()) === JSON.stringify([...(exp.problems ?? [])].sort()), `consistency problems ${JSON.stringify(introduced)} != expected ${JSON.stringify(exp.problems ?? [])}`);
  // Other (non-LSP6) keys
  const otherWrites = Object.fromEntries(writes.filter(w => L.classifyKey(w.key).type === "other").map(w => [w.key, w.value]));
  check(JSON.stringify(otherWrites) === JSON.stringify(Object.fromEntries(Object.entries(exp.other ?? {}).map(([k, v]) => [lc(k), lc(v)]))), `other keys ${JSON.stringify(otherWrites)} != expected`);

  // Bit math sanity: permissions written decode to known bits only (unless malformed on purpose).
  for (const w of writes) {
    if (L.classifyKey(w.key).type === "permissions" && w.value !== "0x" && !(exp.malformed ?? []).includes("permissions")) {
      check((BigInt(w.value) & ~ALL23) === 0n, `permissions ${w.value} has unknown bits`);
    }
  }
  if (exp.noop !== undefined) check(!!built.noop === exp.noop, `noop flag ${!!built.noop} != expected ${exp.noop}`);

  // Safety, computed independently
  const nonDispTouched =
    built.call === "transferOwnership" || built.call === "renounceOwnership" ||
    writes.some(w => {
      const c = L.classifyKey(w.key);
      return c.type === "other" || (c.address && !isDisp(c.address));
    }) ||
    JSON.stringify(pre.listed.filter(a => !isDisp(a)).sort()) !== JSON.stringify(post.listed.filter(a => !isDisp(a)).sort());
  if (built.safety === C.SAFE) {
    check(!nonDispTouched, "SAFE scenario touches a non-disposable controller, other key or ownership");
    check(["setData", "setDataBatch"].includes(built.call), "SAFE scenario must be setData/setDataBatch");
    for (const a of Object.keys(pre.ctl).filter(a => !isDisp(a))) {
      check(JSON.stringify(pre.ctl[a]) === JSON.stringify(post.ctl[a]), `SAFE scenario changes keys of ${a}`);
    }
    check(C.verifySafe(makeCtx(f), built).safe, "catalog verifySafe agrees");
  } else {
    check(nonDispTouched, "REJECT scenario only touches disposables (mislabelled)");
  }
  return errs;
}

const makeCtx = f => C.makeContext({ upAddress: UP, kv: f.kv });
// K01 sends the LSP7 token named in ?lsp7=; the fixtures list no LSP5 assets.
const makeBatchCtx = f => C.makeContext({ upAddress: UP, chainId: L.TESTNET_CHAIN_ID, kv: { ...f.kv, [KEY_LSP3]: LSP3_VALUE }, lsp7Token: LSP7_T });

// K01's token: ?lsp7 wins, else the first LSP5ReceivedAssets entry, else none.
{
  const LSP5_FIRST = lc(PKG_KEYS.LSP5["LSP5ReceivedAssets[]"].index) + "0".repeat(32);
  const kv = { ...FIXTURES[0].kv, [LSP5_FIRST]: "0x" + "55".repeat(20) };
  eq(C.makeContext({ upAddress: UP, kv }).lsp7?.address, "0x" + "55".repeat(20), "K01 token defaults to LSP5ReceivedAssets[0]");
  eq(C.makeContext({ upAddress: UP, kv, lsp7Token: LSP7_T, lsp7Amount: "3" }).lsp7, { address: LSP7_T, amount: 3n, source: "?lsp7" }, "?lsp7 and ?lsp7Amount win");
  eq(C.buildScenario(C.scenarioById("K01"), makeCtx(FIXTURES[0])).available, false, "K01 unavailable without a token");
  ok(C.extraKeysToRead().includes(LSP5_FIRST), "the page reads LSP5ReceivedAssets[0]");
}

// ---------------------------------------------------------------------------
// 5. Context rules (default target never index 1)
// ---------------------------------------------------------------------------

for (const f of FIXTURES) {
  const ctx = makeCtx(f);
  eq(ctx.target?.address, C0, `default target is index 0 (${f.name})`);
  eq(ctx.index1?.address, C1, `index1 detected (${f.name})`);
}
eq(C.defaultTarget([{ index: 1, address: C1 }]), null, "defaultTarget never picks index 1");
eq(C.defaultTarget([{ index: 1, address: C1 }, { index: 2, address: D1 }])?.address, D1, "defaultTarget skips index 1");
eq(C.makeContext({ upAddress: UP, kv: FIXTURES[0].kv, targetAddress: C1 }).target?.address, C1, "explicit target index 1 honoured");
eq(C.makeContext({ upAddress: UP, kv: FIXTURES[0].kv, targetAddress: D1 }).target?.address, C0, "disposable can't be an existing-controller target");

// ---------------------------------------------------------------------------
// 6. Run every scenario in every fixture
// ---------------------------------------------------------------------------

const ids = C.SCENARIOS.map(s => s.id);
eq(new Set(ids).size, ids.length, "scenario IDs unique");
eq(Object.keys(EXPECT).sort(), [...ids].sort(), "an independent expectation exists for every scenario");
C.SCENARIOS.filter(s => s.section === "C").forEach((s, i) => {
  eq(s.id, `C${String(i + 1).padStart(2, "0")}`, `C IDs in order (${s.id})`);
  eq(s.permission, PNAMES[i], `${s.id} is ${PNAMES[i]} (LSP6 bit order)`);
});
for (const s of C.SCENARIOS) {
  ok(/^[A-IK]\d{2}$/.test(s.id) && s.id[0] === s.section, `${s.id} id format`);
  ok(s.title && s.description && s.ui, `${s.id} has title, description and expected UI`);
}

const rows = [];
for (const s of C.SCENARIOS) {
  const row = { id: s.id, built: [], unavailable: [], call: "", writes: "", safety: new Set(), errors: [] };
  for (const f of FIXTURES) {
    const isBatch = s.section === "K";
    const ctx = isBatch ? makeBatchCtx(f) : makeCtx(f);
    const built = C.buildScenario(s, ctx);
    const exp = EXPECT[s.id](f.fx);
    if (exp.unavailable || !built.available) {
      checks++;
      if (!!exp.unavailable !== !built.available) {
        row.errors.push(`${f.name}: catalog ${built.available ? "built it" : `unavailable (${built.reason})`} but expectation says ${exp.unavailable ? "unavailable" : "available"}`);
      } else {
        ok(typeof built.reason === "string" && built.reason.length > 0, `${s.id}@${f.name} unavailable reason`);
      }
      row.unavailable.push(f.name);
      continue;
    }
    row.built.push(f.name);
    row.call ||= built.call;
    row.writes ||= String(isBatch ? (built.calls ?? built.entries).length : built.writes.length);
    row.safety.add(C.SAFETY_LABEL[built.safety] === "SAFE TO SIGN" ? "SAFE" : "REJECT");
    for (const e of (isBatch ? verifyBatch : verifyBuilt)(s, f, built, exp)) row.errors.push(`${f.name}: ${e}`);
  }
  checks++;
  if (row.built.length === 0) row.errors.push("never buildable in any fixture");
  rows.push(row);
}

// ---------------------------------------------------------------------------
// 6b. Generic permission editor (editor.js)
// ---------------------------------------------------------------------------

const editorChecksStart = checks;
{
  // Independent model: erc725.js decode/encode for the named bits, bigint for bit 30.
  const B30 = 1n << 30n;
  const decode = bits => ERC725.decodePermissions(permHex(bits & ~B30));
  const encode = obj => {
    const o = { ...obj };
    delete o.ALL_PERMISSIONS;
    return BigInt(ERC725.encodePermissions(o));
  };
  const expectPreset = {
    "call-to-super": d => ({ ...d, CALL: false, SUPER_CALL: true }),
    "super-to-call": d => ({ ...d, SUPER_CALL: false, CALL: true }),
    "tv-to-super": d => ({ ...d, TRANSFERVALUE: false, SUPER_TRANSFERVALUE: true }),
    "super-to-tv": d => ({ ...d, SUPER_TRANSFERVALUE: false, TRANSFERVALUE: true }),
    "swap-four": d => ({ ...d, CALL: d.SUPER_CALL, SUPER_CALL: d.CALL, TRANSFERVALUE: d.SUPER_TRANSFERVALUE, SUPER_TRANSFERVALUE: d.TRANSFERVALUE }),
    "drop-call": d => ({ ...d, CALL: false, SUPER_CALL: false }),
    "toggle-4337": d => ({ ...d, ERC4337_PERMISSION: !d.ERC4337_PERMISSION }),
    "toggle-unnamed": d => d,
    unchanged: d => d,
  };
  eq(E.PRESETS.map(p => p.id), Object.keys(expectPreset), "editor presets (ids, order)");
  const ERC4337 = BigInt(ERC725.encodePermissions({ ERC4337_PERMISSION: true }));
  const VALUES = [0n, C0_PERMS, C1_PERMS, P("CALL", "TRANSFERVALUE"), P("SUPER_CALL", "SUPER_TRANSFERVALUE"), P("CALL", "SUPER_CALL"),
    ALL23, ALL23 | ERC4337 | B30, P("SIGN") | B30, ERC4337];
  for (const v of VALUES) {
    for (const [id, f] of Object.entries(expectPreset)) {
      const named = encode(f(decode(v)));
      const unnamed = id === "toggle-unnamed" ? (v & B30) ^ B30 : v & B30;
      eq(E.applyPreset(id, v), named | unnamed, `preset ${id} on ${permHex(v)}`);
    }
  }
  // Presets start from the on-chain value: applying two in a row does not stack.
  eq(E.applyPreset("call-to-super", P("CALL")), P("SUPER_CALL"), "preset from on-chain value");
  eq(E.applyPreset("swap-four", E.applyPreset("swap-four", C1_PERMS)), C1_PERMS, "swap-four is its own inverse");

  // One checkbox per bit: 24 named (23 LSP6 + ERC4337_PERMISSION) + unnamed bit 30, unique, in bit order.
  eq(E.EDITOR_BITS.length, 25, "editor has 25 checkboxes");
  eq(E.EDITOR_BITS.map(b => b.mask), [...[...PNAMES.map(n => BigInt(PKG6.PERMISSIONS[n])), ERC4337, B30]].sort((a, b) => (a < b ? -1 : 1)), "editor bits = LSP6 bits + ERC4337 + bit 30");
  ok(E.EDITOR_BITS.some(b => b.label === "(unnamed bit 30)"), "editor labels the unnamed bit 30");
  eq(E.EDITOR_BITS.reduce((acc, b) => E.toggleBit(acc, b.mask), 0n), ALL23 | ERC4337 | B30, "toggling every checkbox sets every bit");

  // describeBits names named and unnamed bits
  eq(E.describeBits(P("CALL") | ERC4337 | B30 | (1n << 200n)), { names: ["CALL", "ERC4337_PERMISSION"], unnamed: ["bit 30", "bit 200"], text: "CALL, ERC4337_PERMISSION, (unnamed bit 30), (unnamed bit 200)" }, "describeBits");
  eq(E.describeBits(0n).text, "none", "describeBits(0)");

  // parsePermissionValue
  eq(E.parsePermissionValue("0x"), { raw: "0x", bits: 0n, wellFormed: true, empty: true, problem: null }, "parse empty");
  eq(E.parsePermissionValue(undefined).empty, true, "parse undefined");
  eq(E.parsePermissionValue(permHex(C1_PERMS).toUpperCase().replace("0X", "0x")).bits, C1_PERMS, "parse 32 bytes (any case)");
  const short = E.parsePermissionValue("0x0400");
  eq([short.bits, short.wellFormed], [P("SUPER_CALL"), false], "parse 2-byte value (left-padded, flagged)");
  const long = E.parsePermissionValue("0x" + "11".repeat(33));
  eq([long.bits, long.wellFormed], [0n, false], "parse 33-byte value (ignored, flagged)");
  eq(E.parsePermissionValue("0xzz").wellFormed, false, "parse non-hex");

  // buildPermissionRequest: ABI-decoded with ethers and compared with independently built keys/values.
  const RANDOM = "0x" + "a1".repeat(20);
  const iface = new ethers.Interface(["function setData(bytes32 dataKey, bytes dataValue)", "function setDataBatch(bytes32[] dataKeys, bytes[] dataValues)"]);
  const decoded = b => {
    const tx = iface.parseTransaction({ data: b.tx.data });
    return tx.name === "setData" ? { call: "setData", kv: [[lc(tx.args[0]), lc(tx.args[1])]] } : { call: "setDataBatch", kv: tx.args[0].map((k, i) => [lc(k), lc(tx.args[1][i])]) };
  };
  const cases = [
    // [name, fixture, chainId, input, expected call, expected kv, safety]
    ["existing controller C0", FIXTURES[0], undefined, { address: C0, bits: C0_PERMS | P("CALL") }, "setData", [[K.perm(C0), lc(permHex(C0_PERMS | P("CALL")))]], C.REJECT],
    ["existing controller C1, add flag ignored", FIXTURES[0], undefined, { address: C1, bits: 0n, addAsController: true }, "setData", [[K.perm(C1), lc(permHex(0n))]], C.REJECT],
    ["disposable-1 not listed, add", FIXTURES[0], undefined, { address: D1, bits: P("SIGN"), addAsController: true }, "setDataBatch",
      [[lc(K.len), lc(ethers.toBeHex(3, 16))], [K.idx(2), D1], [K.perm(D1), lc(permHex(P("SIGN")))]], C.SAFE],
    ["disposable-1 not listed, no add", FIXTURES[0], undefined, { address: D1, bits: P("SIGN") }, "setData", [[K.perm(D1), lc(permHex(P("SIGN")))]], C.SAFE],
    ["disposable-1 listed, add flag ignored", FIXTURES[1], undefined, { address: D1, bits: P("SIGN", "CALL"), addAsController: true }, "setData", [[K.perm(D1), lc(permHex(P("SIGN", "CALL")))]], C.SAFE],
    ["disposable-2 in full fixture (index 3)", FIXTURES[2], undefined, { address: D2, bits: ERC4337 | B30 }, "setData", [[K.perm(D2), lc(permHex(ERC4337 | B30))]], C.SAFE],
    ["random address, add", FIXTURES[2], undefined, { address: RANDOM, bits: P("CALL"), addAsController: true }, "setDataBatch",
      [[lc(K.len), lc(ethers.toBeHex(5, 16))], [K.idx(4), RANDOM], [K.perm(RANDOM), lc(permHex(P("CALL")))]], C.REJECT],
    ["random address, no add", FIXTURES[0], undefined, { address: RANDOM.toUpperCase().replace("0X", "0x"), bits: P("CALL") }, "setData", [[K.perm(RANDOM), lc(permHex(P("CALL")))]], C.REJECT],
    ["mainnet: disposable-1 still SAFE", FIXTURES[0], "0x2a", { address: D1, bits: P("SIGN"), addAsController: true }, "setDataBatch",
      [[lc(K.len), lc(ethers.toBeHex(3, 16))], [K.idx(2), D1], [K.perm(D1), lc(permHex(P("SIGN")))]], C.SAFE],
    ["mainnet: existing controller REJECT", FIXTURES[0], "0x2a", { address: C1, bits: C1_PERMS ^ P("CALL", "SUPER_CALL") }, "setData", [[K.perm(C1), lc(permHex(C1_PERMS ^ P("CALL", "SUPER_CALL")))]], C.REJECT],
    ["profile itself", FIXTURES[0], undefined, { address: UP, bits: P("SIGN") }, "setData", [[K.perm(UP), lc(permHex(P("SIGN")))]], C.REJECT],
  ];
  for (const [name, f, chainId, input, call, kv, safety] of cases) {
    const ctx = C.makeContext({ upAddress: UP, chainId, kv: f.kv });
    const b = E.buildPermissionRequest(ctx, input);
    if (!ok(b.available, `editor ${name}: available`)) continue;
    eq(b.call, call, `editor ${name}: call`);
    eq(b.safety, safety, `editor ${name}: safety`);
    eq(decoded(b), { call, kv }, `editor ${name}: decoded calldata`);
    eq(b.writes.map(w => [w.key, w.value]), kv, `editor ${name}: writes`);
    eq([lc(b.tx.from), lc(b.tx.to)], [UP, UP], `editor ${name}: from = to = profile`);
    const after = L.applyWrites(f.kv, b.writes);
    const arrayProblems = kvs => L.consistencyProblems(kvs, [D1, D2, RANDOM]).filter(p => p.code.startsWith("array")).length;
    ok(arrayProblems(after) <= arrayProblems(f.kv), `editor ${name}: AddressPermissions[] stays consistent`);
    // The non-target controllers never change.
    for (const a of [C0, C1, D1, D2].filter(a => a !== lc(input.address))) {
      eq([after[K.perm(a)], after[K.calls(a)], after[K.data(a)]], [f.kv[K.perm(a)], f.kv[K.calls(a)], f.kv[K.data(a)]], `editor ${name}: ${a.slice(0, 8)} unchanged`);
    }
  }
  // no-op detection, unavailable inputs
  const base = C.makeContext({ upAddress: UP, kv: FIXTURES[0].kv });
  ok(E.buildPermissionRequest(base, { address: C0, bits: C0_PERMS }).noop, "editor: unchanged value is flagged as no-op");
  ok(!E.buildPermissionRequest(base, { address: C0, bits: C0_PERMS | P("CALL") }).noop, "editor: changed value is not a no-op");
  eq(E.buildPermissionRequest(base, { address: "0x1234", bits: 0n }).available, false, "editor: invalid address unavailable");
  eq(E.buildPermissionRequest(null, { address: C0, bits: 0n }).available, false, "editor: no context unavailable");
  eq(E.buildPermissionRequest(base, { address: C0, bits: -1n }).available, false, "editor: negative value unavailable");
  eq(E.buildPermissionRequest(base, { address: C0, bits: 1n << 256n }).available, false, "editor: > 256 bits unavailable");
  eq(E.editorTarget(base, C1), { address: C1, index: 1, listed: true, disposable: false, isProfile: false, onchain: E.parsePermissionValue(permHex(C1_PERMS)) }, "editorTarget(C1)");
  eq(E.editorTarget(base, D1).listed, false, "editorTarget(D1) not listed in base");
}
const editorChecks = checks - editorChecksStart;

// ---------------------------------------------------------------------------
// 6c. LUKSO Mainnet: K01/K03 move value, so they are never SAFE there
// ---------------------------------------------------------------------------

const mainnetChecksStart = checks;
for (const f of FIXTURES) {
  const kv = { ...f.kv, [KEY_LSP3]: LSP3_VALUE };
  const mainnet = C.makeContext({ upAddress: UP, chainId: "0x2a", kv, lsp7Token: LSP7_T });
  const testnet = C.makeContext({ upAddress: UP, chainId: "0x1069", kv, lsp7Token: LSP7_T });
  eq([mainnet.mainnet, testnet.mainnet], [true, false], `ctx.mainnet (${f.name})`);
  // Any chain other than LUKSO Testnet (e.g. ?anyProfile=1 on Ethereum, or no chain): K01/K03 not SAFE either.
  for (const other of ["0x1", undefined]) {
    const o = C.makeContext({ upAddress: UP, chainId: other, kv, lsp7Token: LSP7_T });
    for (const id of ["K01", "K03"]) eq(C.buildScenario(C.scenarioById(id), o).safety, C.REJECT, `${id} REJECT ONLY on chain ${other} (${f.name})`);
  }
  for (const id of ["K01", "K03"]) {
    const m = C.buildScenario(C.scenarioById(id), mainnet);
    const t = C.buildScenario(C.scenarioById(id), testnet);
    eq([m.available, m.safety], [true, C.REJECT], `${id} REJECT ONLY on mainnet (${f.name})`);
    ok(m.notes.some(n => /MAINNET/.test(n)), `${id} carries the mainnet note (${f.name})`);
    eq(t.safety, C.SAFE, `${id} SAFE on testnet (${f.name})`);
    // Even a batch that claims SAFE is not SAFE on mainnet.
    eq(C.verifySafe(mainnet, { ...t }).safe, false, `${id}: verifySafe rejects batches on mainnet (${f.name})`);
    eq(m.tx.data, t.tx.data, `${id} calldata identical on both chains (${f.name})`);
  }
  // Everything else classifies the same on both chains (SAFE only for disposable controllers).
  for (const s of C.SCENARIOS.filter(s => !["K01", "K03"].includes(s.id))) {
    const m = C.buildScenario(s, mainnet);
    const t = C.buildScenario(s, testnet);
    eq([m.available, m.safety], [t.available, t.safety], `${s.id} same availability/safety on mainnet (${f.name})`);
  }
}
const mainnetChecks = checks - mainnetChecksStart;

// ---------------------------------------------------------------------------
// 7. Docs list every scenario
// ---------------------------------------------------------------------------

const md = path.join(HERE, "SCENARIOS.md");
if (ok(existsSync(md), "SCENARIOS.md exists")) {
  const text = readFileSync(md, "utf8");
  for (const id of ids) ok(new RegExp(`\\b${id}\\b`).test(text), `SCENARIOS.md mentions ${id}`);
}
ok(existsSync(path.join(HERE, "README.md")), "README.md exists");

// ---------------------------------------------------------------------------
// 8. Report
// ---------------------------------------------------------------------------

const pad = (s, n) => String(s).padEnd(n);
console.log(`\nConstants: ${constantChecks} checks against @lukso/lsp6-contracts, @lukso/lsp-smart-contracts, @erc725/erc725.js, ethers`);
console.log(`Permission editor: ${editorChecks} checks; mainnet rules: ${mainnetChecks} checks`);
console.log(`Fixtures: ${FIXTURES.map(f => f.name).join(", ")}\n`);
console.log(`${pad("ID", 5)}${pad("call", 19)}${pad("#w", 4)}${pad("safety", 13)}${pad("built in", 30)}${pad("unavailable in", 30)}result`);
console.log("-".repeat(108));
for (const r of rows) {
  console.log(`${pad(r.id, 5)}${pad(r.call, 19)}${pad(r.writes, 4)}${pad([...r.safety].join("/"), 13)}${pad(r.built.join(","), 30)}${pad(r.unavailable.join(",") || "-", 30)}${r.errors.length ? "FAIL" : "ok"}`);
  for (const e of r.errors) failures.push(`${r.id} ${e}`);
}
const bySection = {};
for (const s of C.SCENARIOS) bySection[s.section] = (bySection[s.section] ?? 0) + 1;
console.log("-".repeat(108));
console.log(`Scenarios: ${C.SCENARIOS.length} (${Object.entries(bySection).map(([k, v]) => `${k}:${v}`).join(" ")})`);
console.log(`Builds verified: ${rows.reduce((a, r) => a + r.built.length, 0)}; checks: ${checks}; failures: ${failures.length}`);
if (failures.length) {
  console.log("\nFAILURES:");
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
console.log("ALL CHECKS PASSED");
