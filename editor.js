// Generic permission editor ("Requested permissions" at the top of the page):
// pick ANY controller address, start from its on-chain
// AddressPermissions:Permissions:<address> value, change bits (checkboxes or
// presets) and send setData (or, for an address that is not a controller yet,
// setDataBatch that also appends it to AddressPermissions[]).
//
// Pure functions only: app.js renders and sends, check.mjs tests them.

import * as L from "./lsp6.js";
import { SAFE, REJECT, verifySafe } from "./catalog.js";

/** Bit 30 has no LSP6 name: used to test how a wallet shows an unknown bit. */
export const UNNAMED_BIT = 30;
const UNNAMED = 1n << BigInt(UNNAMED_BIT);

/** One checkbox per bit: every named LSP6 bit (incl. ERC4337_PERMISSION) in bit order, then the unnamed bit 30. */
export const EDITOR_BITS = [
  ...L.NAMED_PERMISSION_NAMES.map(name => ({ name, label: name, mask: BigInt(L.NAMED_PERMISSIONS[name]) })),
  { name: `BIT_${UNNAMED_BIT}`, label: `(unnamed bit ${UNNAMED_BIT})`, mask: UNNAMED },
].sort((a, b) => (a.mask < b.mask ? -1 : a.mask > b.mask ? 1 : 0));

const P = name => BigInt(L.NAMED_PERMISSIONS[name]);
/** Removes `from`, adds `to`. */
const move = (from, to) => v => (v & ~P(from)) | P(to);
/** Swaps the two bits of each pair: new a = old b, new b = old a. */
const swapPairs = pairs => v =>
  pairs.reduce((acc, [a, b]) => {
    const hadA = (v & P(a)) !== 0n;
    const hadB = (v & P(b)) !== 0n;
    let next = acc & ~(P(a) | P(b));
    if (hadA) next |= P(b);
    if (hadB) next |= P(a);
    return next;
  }, v);

/**
 * Presets. Each one is applied to the ON-CHAIN value (not to the current
 * checkboxes), so pressing two presets in a row does not stack them.
 */
export const PRESETS = [
  { id: "call-to-super", label: "CALL → SUPER_CALL", summary: "Remove CALL, add SUPER_CALL.", apply: move("CALL", "SUPER_CALL") },
  { id: "super-to-call", label: "SUPER_CALL → CALL", summary: "Remove SUPER_CALL, add CALL.", apply: move("SUPER_CALL", "CALL") },
  { id: "tv-to-super", label: "TRANSFERVALUE → SUPER_TRANSFERVALUE", summary: "Remove TRANSFERVALUE, add SUPER_TRANSFERVALUE.", apply: move("TRANSFERVALUE", "SUPER_TRANSFERVALUE") },
  { id: "super-to-tv", label: "SUPER_TRANSFERVALUE → TRANSFERVALUE", summary: "Remove SUPER_TRANSFERVALUE, add TRANSFERVALUE.", apply: move("SUPER_TRANSFERVALUE", "TRANSFERVALUE") },
  {
    id: "swap-four",
    label: "Swap all four SUPER_ ↔ plain (CALL, SUPER_CALL, TRANSFERVALUE, SUPER_TRANSFERVALUE)",
    summary: "CALL ↔ SUPER_CALL and TRANSFERVALUE ↔ SUPER_TRANSFERVALUE: each of the four bits takes the value of its partner.",
    apply: swapPairs([["CALL", "SUPER_CALL"], ["TRANSFERVALUE", "SUPER_TRANSFERVALUE"]]),
  },
  { id: "drop-call", label: "Drop CALL and SUPER_CALL", summary: "Remove CALL and SUPER_CALL.", apply: v => v & ~(P("CALL") | P("SUPER_CALL")) },
  { id: "toggle-4337", label: "Toggle ERC4337_PERMISSION only", summary: "Flip ERC4337_PERMISSION (bit 23).", apply: v => v ^ P("ERC4337_PERMISSION") },
  { id: "toggle-unnamed", label: `Toggle an unnamed bit (bit ${UNNAMED_BIT})`, summary: `Flip bit ${UNNAMED_BIT}, which has no LSP6 name.`, apply: v => v ^ UNNAMED },
  { id: "unchanged", label: "Unchanged", summary: "Back to the on-chain value.", apply: v => v },
];
export const presetById = id => PRESETS.find(p => p.id === id);
export const applyPreset = (id, onchainBits) => {
  const p = presetById(id);
  if (!p) throw new Error(`unknown preset ${id}`);
  return p.apply(onchainBits) & MASK_256;
};

const MASK_256 = (1n << 256n) - 1n;

/**
 * Reads an AddressPermissions:Permissions value as the page received it.
 * LSP6 wants exactly 32 bytes. A shorter value is read left-padded, a longer
 * one as 0; `wellFormed: false` tells the UI to show the raw value and warn.
 */
export function parsePermissionValue(raw) {
  const value = L.isEmpty(raw) ? "0x" : L.lc(raw);
  if (!L.isHexBytes(value)) return { raw: value, bits: 0n, wellFormed: false, empty: false, problem: "not hex bytes" };
  if (value === "0x") return { raw: value, bits: 0n, wellFormed: true, empty: true, problem: null };
  const len = L.byteLength(value);
  if (len === 32) return { raw: value, bits: BigInt(value), wellFormed: true, empty: false, problem: null };
  if (len < 32) return { raw: value, bits: BigInt(value), wellFormed: false, empty: false, problem: `${len} bytes, LSP6 expects 32 (read here as left-padded)` };
  return { raw: value, bits: 0n, wellFormed: false, empty: false, problem: `${len} bytes, LSP6 expects 32 (ignored)` };
}

/** Readable description of a permissions value: named bits plus any unnamed bits. */
export function describeBits(bits) {
  const names = L.namedPermissionNames(bits);
  const unnamed = L.unnamedPermissionBits(bits);
  const unnamedList = [];
  for (let i = 0; i < 256 && unnamed >> BigInt(i) !== 0n; i++) if ((unnamed >> BigInt(i)) & 1n) unnamedList.push(`bit ${i}`);
  return { names, unnamed: unnamedList, text: [...names, ...unnamedList.map(b => `(unnamed ${b})`)].join(", ") || "none" };
}

export const toggleBit = (bits, mask) => bits ^ mask;

/** The editor's view of an address in a context: listed?, on-chain value, disposable?. */
export function editorTarget(ctx, address) {
  const addr = L.lc(address);
  const plan = new L.WritePlan(ctx.kv);
  const index = plan.indexOf(addr);
  const onchain = parsePermissionValue(L.getValue(ctx.kv, L.permissionsKey(addr)));
  return {
    address: addr,
    index,
    listed: index >= 0,
    disposable: L.DISPOSABLES.includes(addr),
    isProfile: L.sameAddress(addr, ctx.upAddress),
    onchain,
  };
}

/**
 * Builds the request in the same shape as a scenario build (call, writes,
 * safety, subject, notes, tx), so app.js can cross-check and send it with the
 * scenario code path.
 *
 * - Without addAsController: setData(AddressPermissions:Permissions:<address>, value).
 * - With addAsController and the address NOT in AddressPermissions[]:
 *   setDataBatch(length + 1, AddressPermissions[length] = address, permissions).
 *   Ignored (with a note) when the address is listed already.
 *
 * SAFE only when the address is one of the disposable controllers and the
 * generic verifySafe check passes; everything else is REJECT ONLY (also on
 * Mainnet, same rule).
 */
export function buildPermissionRequest(ctx, { address, bits, addAsController = false }) {
  if (!ctx) return { available: false, reason: "Connect first (the page needs the profile's live state)." };
  if (!L.isAddress(address ?? "")) return { available: false, reason: "Enter a controller address (0x + 40 hex characters)." };
  if (typeof bits !== "bigint" || bits < 0n || bits > MASK_256) return { available: false, reason: "Invalid permissions value." };
  const t = editorTarget(ctx, address);
  const value = L.permissionsHex(bits);
  const names = describeBits(bits).text;
  const plan = new L.WritePlan(ctx.kv);
  const notes = [];
  const adding = addAsController && !t.listed;
  if (addAsController && t.listed) notes.push(`Already listed at AddressPermissions[${t.index}]: only its permissions are written.`);
  if (adding) plan.pushToArray(t.address);
  plan.set(L.permissionsKey(t.address), value, `Permissions of ${t.address} = ${names}`);
  if (adding && bits === 0n) notes.push("Adds a controller with no permissions (LSP6 lists it, but it can do nothing).");
  if (!adding && !t.listed) notes.push("Not in AddressPermissions[]: this writes only its Permissions key (tick “add as new controller” to also list it).");
  if (t.isProfile) notes.push("This is the profile's own address.");
  const noop = !adding && value === t.onchain.raw ? "no-op: the requested value equals the on-chain value" : undefined;
  const built = {
    available: true,
    call: plan.writes.length === 1 ? "setData" : "setDataBatch",
    writes: plan.writes,
    notes,
    malformed: [],
    noop,
    adding,
    target: t,
    requested: { bits, value, names },
    safety: t.disposable ? SAFE : REJECT,
    subject: `${t.disposable ? (t.address === L.DISPOSABLE_1 ? "disposable-1" : "disposable-2") : t.address}${adding ? " (add as new controller)" : ""}`,
  };
  if (built.safety === SAFE) {
    const v = verifySafe(ctx, built);
    if (!v.safe) {
      built.safety = REJECT;
      built.downgraded = v.reasons;
      notes.push(`Downgraded to REJECT ONLY: ${v.reasons.join("; ")}`);
    }
  }
  built.tx = L.buildTxRequest(ctx.upAddress, built);
  return built;
}
