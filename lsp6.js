// LSP6 helpers shared by the page (app.js) and the Node self-check (check.mjs).
//
// Dependency-free on purpose: the browser cannot import the @lukso packages,
// so the constants are copied here and check.mjs asserts they are identical to
// the installed packages. The ABI encoder is hand-written so check.mjs can
// verify it independently by decoding with ethers.

// ---------------------------------------------------------------------------
// Constants copied from @lukso/lsp6-contracts (dist/constants.mjs, v0.15.5)
// ---------------------------------------------------------------------------

export const PERMISSIONS = {
  CHANGEOWNER: "0x0000000000000000000000000000000000000000000000000000000000000001",
  ADDCONTROLLER: "0x0000000000000000000000000000000000000000000000000000000000000002",
  EDITPERMISSIONS: "0x0000000000000000000000000000000000000000000000000000000000000004",
  ADDEXTENSIONS: "0x0000000000000000000000000000000000000000000000000000000000000008",
  CHANGEEXTENSIONS: "0x0000000000000000000000000000000000000000000000000000000000000010",
  ADDUNIVERSALRECEIVERDELEGATE: "0x0000000000000000000000000000000000000000000000000000000000000020",
  CHANGEUNIVERSALRECEIVERDELEGATE: "0x0000000000000000000000000000000000000000000000000000000000000040",
  REENTRANCY: "0x0000000000000000000000000000000000000000000000000000000000000080",
  SUPER_TRANSFERVALUE: "0x0000000000000000000000000000000000000000000000000000000000000100",
  TRANSFERVALUE: "0x0000000000000000000000000000000000000000000000000000000000000200",
  SUPER_CALL: "0x0000000000000000000000000000000000000000000000000000000000000400",
  CALL: "0x0000000000000000000000000000000000000000000000000000000000000800",
  SUPER_STATICCALL: "0x0000000000000000000000000000000000000000000000000000000000001000",
  STATICCALL: "0x0000000000000000000000000000000000000000000000000000000000002000",
  SUPER_DELEGATECALL: "0x0000000000000000000000000000000000000000000000000000000000004000",
  DELEGATECALL: "0x0000000000000000000000000000000000000000000000000000000000008000",
  DEPLOY: "0x0000000000000000000000000000000000000000000000000000000000010000",
  SUPER_SETDATA: "0x0000000000000000000000000000000000000000000000000000000000020000",
  SETDATA: "0x0000000000000000000000000000000000000000000000000000000000040000",
  ENCRYPT: "0x0000000000000000000000000000000000000000000000000000000000080000",
  DECRYPT: "0x0000000000000000000000000000000000000000000000000000000000100000",
  SIGN: "0x0000000000000000000000000000000000000000000000000000000000200000",
  EXECUTE_RELAY_CALL: "0x0000000000000000000000000000000000000000000000000000000000400000",
};

/** LSP6's own "ALL_PERMISSIONS" constant. NOT all 23 bits: it leaves out REENTRANCY, SUPER_DELEGATECALL and DELEGATECALL. */
export const ALL_PERMISSIONS = "0x00000000000000000000000000000000000000000000000000000000007f3f7f";

export const CALLTYPE = {
  VALUE: "0x00000001",
  CALL: "0x00000002",
  STATICCALL: "0x00000004",
  DELEGATECALL: "0x00000008",
};

export const LSP6DataKeys = {
  "AddressPermissions[]": {
    length: "0xdf30dba06db6a30e65354d9a64c609861f089545ca58c6b4dbe31a5f338cb0e3",
    index: "0xdf30dba06db6a30e65354d9a64c60986",
  },
  AddressPermissionsPrefix: "0x4b80742de2bf",
  "AddressPermissions:Permissions": "0x4b80742de2bf82acb3630000",
  "AddressPermissions:AllowedERC725YDataKeys": "0x4b80742de2bf866c29110000",
  "AddressPermissions:AllowedCalls": "0x4b80742de2bf393a64c70000",
};

export const INTERFACE_ID_LSP6 = "0x23f34c62";

// ---------------------------------------------------------------------------
// Other constants (verified by check.mjs against @lukso/lsp-smart-contracts,
// @erc725/erc725.js and ethers)
// ---------------------------------------------------------------------------

/** From @lukso/lsp-smart-contracts INTERFACE_IDS. */
export const INTERFACE_IDS = {
  LSP7DigitalAsset: "0xc52d6008",
  LSP8IdentifiableDigitalAsset: "0x3a271706",
};

/** From @lukso/lsp-smart-contracts LSP1_TYPE_IDS. */
export const LSP1_TYPE_IDS = {
  LSP7Tokens_RecipientNotification: "0x20804611b3e2ea21c480dc465142210acf4a2485947541770ec1fb87dee4a55c",
};

/** ERC725Y data keys used by the scenarios. */
export const DATA_KEYS = {
  LSP3Profile: "0x5ef83ad9559033e6e941db7d7c495acdce616347d28e90c7ce47cbfcfcad3bc5",
  "LSP5ReceivedAssets[]": {
    length: "0x6460ee3c0aac563ccbf76d6e1d07bada78e3a9514e6382b736ed3f478ab7b90b",
    index: "0x6460ee3c0aac563ccbf76d6e1d07bada",
  },
  LSP5ReceivedAssetsMap: "0x812c4334633eb816c80d0000",
  "LSP12IssuedAssets[]": {
    length: "0x7c8c3416d6cda87cd42c71ea1843df28ac4850354f988d55ee2eaa47b6dc05cd",
    index: "0x7c8c3416d6cda87cd42c71ea1843df28",
  },
  LSP17ExtensionPrefix: "0xcee78b4094da860110960000",
  LSP1UniversalReceiverDelegate: "0x0cfc51aec37c55a4d0b1a65c6255c4bf2fbdf6277f3cc0730c45b828b6db8b47",
  LSP1UniversalReceiverDelegatePrefix: "0x0cfc51aec37c55a4d0b10000",
};

/** 4-byte selectors (bytes4(keccak256(signature))). */
export const SELECTORS = {
  "setData(bytes32,bytes)": "0x7f23690c",
  "setDataBatch(bytes32[],bytes[])": "0x97902421",
  "getData(bytes32)": "0x54f6127f",
  "getDataBatch(bytes32[])": "0xdedff9c6",
  "transferOwnership(address)": "0xf2fde38b",
  // Batches (K scenarios)
  "execute(uint256,address,uint256,bytes)": "0x44c028fe",
  "executeBatch(uint256[],address[],uint256[],bytes[])": "0x31858452",
  "batchCalls(bytes[])": "0x6963d438",
  "renounceOwnership()": "0x715018a6",
  // LSP26 follow (K05)
  "follow(address)": "0x4dbf27cc",
  // LSP7 transfer
  "transfer(address,address,uint256,bool,bytes)": "0x760d9bba",
  // LSP8 transfer
  "transfer(address,address,bytes32,bool,bytes)": "0x511b6952",
  // Demo selector for the LSP17 extension scenarios (no real function).
  "controllerTxDemo()": "0xf237300f",
};

/**
 * Throwaway addresses: the last 20 bytes of keccak256(seed). Nobody holds a
 * private key for them, so a controller entry for them can never act.
 */
export const DEMO_ADDRESSES = {
  disposable1: { seed: "controller-tx-demo/disposable-1", address: "0xe9064d9db501531ee4d7b962f4fe325217d07832" },
  disposable2: { seed: "controller-tx-demo/disposable-2", address: "0xa3336768645b0c39fd66ccc63bbab3dcf91b7cce" },
  targetContract: { seed: "controller-tx-demo/target-contract", address: "0x145646c2e22eb88287a91c546c54be1215ca7474" },
  recipient: { seed: "controller-tx-demo/recipient", address: "0xd1418add0e6a0191def54d0e5ddc61981f8cc1cd" },
  extension: { seed: "controller-tx-demo/extension", address: "0x18f7bc9875b870bdaf5937689475629b338eb716" },
  delegate: { seed: "controller-tx-demo/delegate", address: "0x3d2fb7e482871378768fe0d2cd67a444da87e2a0" },
  urd: { seed: "controller-tx-demo/urd", address: "0x900154fe2f2d60b16a2002adc604327256ba2e4a" },
};

/** Where the K batch scenarios send their tiny LYX/LSP7 amounts (owner-chosen test address). */
export const BATCH_RECIPIENT = "0x8d667ea82fd5dcaedcd2f206f4bd6c7677a4fc67";
/** 0.0001 LYX(t) in wei: the tiny amount each K transfer sends. */
export const TINY_LYX = 10n ** 14n;
/** 0.01 LYX(t) in wei: the amount the display-only K05/K06 scenarios send (they are never signed). */
export const SMALL_LYX = 10n ** 16n;
/** The LSP26 Follower System on LUKSO Testnet (code and `follow(address)` verified with eth_getCode on 2026-12-08). */
export const LSP26_FOLLOWER_SYSTEM = "0xf01103e5a9909fc0dbe8166da7085e0285daddca";

export const DISPOSABLE_1 = DEMO_ADDRESSES.disposable1.address;
export const DISPOSABLE_2 = DEMO_ADDRESSES.disposable2.address;
export const DISPOSABLES = [DISPOSABLE_1, DISPOSABLE_2];

export const ANY_ADDRESS = "0xffffffffffffffffffffffffffffffffffffffff";
export const ANY_BYTES4 = "0xffffffff";

/** The test profile this page is made for (LUKSO Testnet). */
export const TEST_PROFILE = {
  chainId: "0x1069",
  chainIdDecimal: 4201,
  address: "0x7f88f355fbdaf681c7b8341dffd02375ab5a0ed2",
  keyManager: "0x5756a334c87a27a08757a9dc725601d5f0b2eb89",
};
export const MAINNET_CHAIN_ID = "0x2a";
export const TESTNET_CHAIN_ID = TEST_PROFILE.chainId;
/** The two networks the page knows (network switch, guard, banner). */
export const NETWORKS = [
  { chainId: TESTNET_CHAIN_ID, decimal: 4201, name: "LUKSO Testnet" },
  { chainId: MAINNET_CHAIN_ID, decimal: 42, name: "LUKSO Mainnet" },
];
export const networkOf = chainId => NETWORKS.find(n => n.chainId === lc(chainId ?? "")) ?? null;
export const isMainnet = chainId => !!chainId && lc(chainId) === MAINNET_CHAIN_ID;

// ---------------------------------------------------------------------------
// Hex helpers
// ---------------------------------------------------------------------------

export const PERMISSION_NAMES = Object.keys(PERMISSIONS);
export const ALL_23_BITS = PERMISSION_NAMES.reduce((acc, name) => acc | BigInt(PERMISSIONS[name]), 0n);

export const strip0x = h => (h.startsWith("0x") || h.startsWith("0X") ? h.slice(2) : h);
export const isHexBytes = v => typeof v === "string" && /^0x([0-9a-fA-F]{2})*$/.test(v);
export const byteLength = v => strip0x(v).length / 2;
export const lc = v => String(v).toLowerCase();
export const isAddress = v => typeof v === "string" && /^0x[0-9a-fA-F]{40}$/.test(v);
export const sameAddress = (a, b) => !!a && !!b && lc(a) === lc(b);
export const isEmpty = v => v === undefined || v === null || v === "0x" || v === "";

export const padLeft = (hex, bytes) => {
  const h = strip0x(hex);
  if (h.length > bytes * 2) throw new Error(`value ${hex} longer than ${bytes} bytes`);
  return h.padStart(bytes * 2, "0");
};
export const padRight32 = hex => {
  const h = strip0x(hex);
  const rem = h.length % 64;
  return rem === 0 ? h : h + "0".repeat(64 - rem);
};
export const uintHex = (n, bytes) => "0x" + padLeft(BigInt(n).toString(16), bytes);
export const uint128 = n => uintHex(n, 16);

export const bit = name => {
  if (!(name in PERMISSIONS)) throw new Error(`unknown permission ${name}`);
  return BigInt(PERMISSIONS[name]);
};
export const bitsOf = (...names) => names.reduce((acc, n) => acc | bit(n), 0n);
export const permissionsHex = bits => uintHex(bits, 32);
export const permissionsFromHex = v => (isEmpty(v) ? 0n : BigInt(v));
export const permissionNames = bits => PERMISSION_NAMES.filter(n => (bits & bit(n)) !== 0n);
export const unknownPermissionBits = bits => bits & ~ALL_23_BITS;

/**
 * Permission bits newer than @lukso/lsp6-contracts 0.15.5. Copied from
 * @erc725/erc725.js (LSP6 permissions, v0.28.2); check.mjs compares them.
 * Kept out of PERMISSIONS so the scenario catalog stays on the 23 bits of the
 * installed LSP6 package.
 */
export const EXTRA_PERMISSIONS = {
  ERC4337_PERMISSION: "0x0000000000000000000000000000000000000000000000000000000000800000",
};
/** Every named bit the page displays: the 23 LSP6 bits plus EXTRA_PERMISSIONS. */
export const NAMED_PERMISSIONS = { ...PERMISSIONS, ...EXTRA_PERMISSIONS };
export const NAMED_PERMISSION_NAMES = Object.keys(NAMED_PERMISSIONS);
export const ALL_NAMED_BITS = NAMED_PERMISSION_NAMES.reduce((acc, name) => acc | BigInt(NAMED_PERMISSIONS[name]), 0n);
export const namedPermissionNames = bits => NAMED_PERMISSION_NAMES.filter(n => (bits & BigInt(NAMED_PERMISSIONS[n])) !== 0n);
export const unnamedPermissionBits = bits => bits & ~ALL_NAMED_BITS;

// ---------------------------------------------------------------------------
// Data keys
// ---------------------------------------------------------------------------

export const ARRAY_LENGTH_KEY = LSP6DataKeys["AddressPermissions[]"].length;
export const arrayIndexKey = i => LSP6DataKeys["AddressPermissions[]"].index + padLeft(BigInt(i).toString(16), 16);
const mappingKey = (prefix, addr) => {
  if (!isAddress(addr)) throw new Error(`not an address: ${addr}`);
  return lc(prefix + strip0x(addr));
};
export const permissionsKey = addr => mappingKey(LSP6DataKeys["AddressPermissions:Permissions"], addr);
export const allowedCallsKey = addr => mappingKey(LSP6DataKeys["AddressPermissions:AllowedCalls"], addr);
export const allowedDataKey = addr => mappingKey(LSP6DataKeys["AddressPermissions:AllowedERC725YDataKeys"], addr);
export const lsp17ExtensionKey = selector => lc(DATA_KEYS.LSP17ExtensionPrefix + padLeft(selector, 4) + "00".repeat(16));
export const lsp1DelegateTypedKey = typeId => lc(DATA_KEYS.LSP1UniversalReceiverDelegatePrefix + strip0x(typeId).slice(0, 40));
export const LSP17_DEMO_KEY = lsp17ExtensionKey(SELECTORS["controllerTxDemo()"]);
export const LSP1_TYPED_DEMO_KEY = lsp1DelegateTypedKey(LSP1_TYPE_IDS.LSP7Tokens_RecipientNotification);

/** Classifies a data key: arrayLength | arrayIndex | permissions | allowedCalls | allowedData | other. */
export const classifyKey = key => {
  const k = lc(key);
  if (k === ARRAY_LENGTH_KEY) return { type: "arrayLength" };
  if (k.length === 66 && k.startsWith(LSP6DataKeys["AddressPermissions[]"].index)) {
    return { type: "arrayIndex", index: Number(BigInt("0x" + k.slice(34))) };
  }
  const tail = "0x" + k.slice(26);
  if (k.length === 66 && k.startsWith(LSP6DataKeys["AddressPermissions:Permissions"])) return { type: "permissions", address: tail };
  if (k.length === 66 && k.startsWith(LSP6DataKeys["AddressPermissions:AllowedCalls"])) return { type: "allowedCalls", address: tail };
  if (k.length === 66 && k.startsWith(LSP6DataKeys["AddressPermissions:AllowedERC725YDataKeys"])) return { type: "allowedData", address: tail };
  return { type: "other" };
};

/** Readable names for known keys and prefixes (raw view + AllowedData decoding). */
export const KNOWN_KEY_NAMES = [
  [DATA_KEYS.LSP3Profile, "LSP3Profile"],
  [DATA_KEYS["LSP5ReceivedAssets[]"].length, "LSP5ReceivedAssets[] (length)"],
  [DATA_KEYS["LSP5ReceivedAssets[]"].index, "LSP5ReceivedAssets[] index prefix"],
  [DATA_KEYS.LSP5ReceivedAssetsMap, "LSP5ReceivedAssetsMap:<address> prefix"],
  [DATA_KEYS["LSP12IssuedAssets[]"].length, "LSP12IssuedAssets[] (length)"],
  [DATA_KEYS["LSP12IssuedAssets[]"].index, "LSP12IssuedAssets[] index prefix"],
  [DATA_KEYS.LSP1UniversalReceiverDelegate, "LSP1UniversalReceiverDelegate"],
  [DATA_KEYS.LSP1UniversalReceiverDelegatePrefix, "LSP1UniversalReceiverDelegate:<typeId> prefix"],
  [DATA_KEYS.LSP17ExtensionPrefix, "LSP17Extension:<bytes4> prefix"],
];
export const knownKeyName = key => {
  const k = lc(key);
  for (const [known, name] of KNOWN_KEY_NAMES) if (k === known) return name;
  return undefined;
};

/** A short readable name for any key the scenarios write. */
export const describeKey = key => {
  const c = classifyKey(key);
  switch (c.type) {
    case "arrayLength": return "AddressPermissions[] (length)";
    case "arrayIndex": return `AddressPermissions[${c.index}]`;
    case "permissions": return `AddressPermissions:Permissions:${c.address}`;
    case "allowedCalls": return `AddressPermissions:AllowedCalls:${c.address}`;
    case "allowedData": return `AddressPermissions:AllowedERC725YDataKeys:${c.address}`;
    default: {
      const k = lc(key);
      if (k === DATA_KEYS.LSP1UniversalReceiverDelegate) return "LSP1UniversalReceiverDelegate";
      if (k.startsWith(DATA_KEYS.LSP17ExtensionPrefix)) return `LSP17Extension:0x${k.slice(26, 34)}`;
      if (k.startsWith(DATA_KEYS.LSP1UniversalReceiverDelegatePrefix)) return `LSP1UniversalReceiverDelegate:0x${k.slice(26)}…`;
      return knownKeyName(k) ?? k;
    }
  }
};

// ---------------------------------------------------------------------------
// CompactBytesArray, AllowedCalls, AllowedERC725YDataKeys
// ---------------------------------------------------------------------------

export const encodeCompactBytesArray = items =>
  "0x" + items.map(item => padLeft(byteLength(item).toString(16), 2) + strip0x(item)).join("");

/** Returns { items } or { error }. `0x` decodes to no items. */
export const decodeCompactBytesArray = value => {
  if (!isHexBytes(value)) return { error: "not hex bytes" };
  const hex = strip0x(value);
  const items = [];
  let offset = 0;
  while (offset < hex.length) {
    if (offset + 4 > hex.length) return { error: `dangling length prefix at byte ${offset / 2}` };
    const len = parseInt(hex.slice(offset, offset + 4), 16);
    offset += 4;
    if (offset + len * 2 > hex.length) return { error: `entry declares ${len} bytes but only ${(hex.length - offset) / 2} remain` };
    items.push("0x" + hex.slice(offset, offset + len * 2));
    offset += len * 2;
  }
  return { items };
};

export const CALLTYPE_NAMES = [
  [0x1, "VALUE"],
  [0x2, "CALL"],
  [0x4, "STATICCALL"],
  [0x8, "DELEGATECALL"],
];
export const callTypeBits = (...names) => names.reduce((acc, n) => acc | Number(BigInt(CALLTYPE[n])), 0);
export const callTypeNames = bits => CALLTYPE_NAMES.filter(([b]) => (bits & b) !== 0).map(([, n]) => n);

/** One AllowedCalls entry (32 bytes): bytes4 callTypes | address | bytes4 interfaceId | bytes4 selector. */
export const allowedCallEntry = ({ callTypes, address = ANY_ADDRESS, interfaceId = ANY_BYTES4, selector = ANY_BYTES4 }) =>
  "0x" + padLeft(callTypes.toString(16), 4) + padLeft(address, 20) + padLeft(interfaceId, 4) + padLeft(selector, 4);

export const encodeAllowedCalls = entries => (entries.length === 0 ? "0x" : lc(encodeCompactBytesArray(entries.map(allowedCallEntry))));

/** Returns { entries } or { error }. */
export const decodeAllowedCalls = value => {
  if (isEmpty(value)) return { entries: [] };
  const cba = decodeCompactBytesArray(value);
  if (cba.error) return { error: cba.error };
  const entries = [];
  for (const [i, item] of cba.items.entries()) {
    if (byteLength(item) !== 32) return { error: `entry ${i} is ${byteLength(item)} bytes, expected 32` };
    const h = strip0x(item);
    const callTypes = parseInt(h.slice(0, 8), 16);
    entries.push({
      callTypes,
      callTypeNames: callTypeNames(callTypes),
      address: "0x" + h.slice(8, 48),
      interfaceId: "0x" + h.slice(48, 56),
      selector: "0x" + h.slice(56, 64),
    });
  }
  return { entries };
};

export const describeAllowedCall = e => {
  const any = v => /^0xf+$/i.test(v);
  return `${e.callTypeNames.join("+") || "no call type"} → ${any(e.address) ? "any address" : e.address}` +
    `${any(e.interfaceId) ? "" : `, interface ${e.interfaceId}`}` +
    `, ${any(e.selector) ? "any function" : `function ${e.selector}`}`;
};

export const encodeAllowedDataKeys = keys => (keys.length === 0 ? "0x" : lc(encodeCompactBytesArray(keys)));

/** Returns { keys } or { error }. Entries must be 1..32 bytes (LSP6). */
export const decodeAllowedDataKeys = value => {
  if (isEmpty(value)) return { keys: [] };
  const cba = decodeCompactBytesArray(value);
  if (cba.error) return { error: cba.error };
  for (const [i, item] of cba.items.entries()) {
    const n = byteLength(item);
    if (n < 1 || n > 32) return { error: `entry ${i} is ${n} bytes, expected 1..32` };
  }
  return { keys: cba.items };
};

// ---------------------------------------------------------------------------
// Minimal ABI encoding (independently verified with ethers in check.mjs)
// ---------------------------------------------------------------------------

const word = n => padLeft(BigInt(n).toString(16), 32);
const encodeBytesTail = v => word(byteLength(v)) + padRight32(v);

export const abiEncodeSetData = (key, value) =>
  SELECTORS["setData(bytes32,bytes)"] + padLeft(key, 32) + word(64) + encodeBytesTail(value);

export const abiEncodeSetDataBatch = (keys, values) => {
  if (keys.length !== values.length) throw new Error("keys/values length mismatch");
  const keysPart = word(keys.length) + keys.map(k => padLeft(k, 32)).join("");
  const tails = values.map(encodeBytesTail);
  let offset = 32 * values.length;
  const offsets = tails.map(t => {
    const o = word(offset);
    offset += t.length / 2;
    return o;
  });
  const valuesPart = word(values.length) + offsets.join("") + tails.join("");
  return SELECTORS["setDataBatch(bytes32[],bytes[])"] + word(64) + word(64 + keysPart.length / 2) + keysPart + valuesPart;
};

export const abiEncodeAddressCall = (signature, address) => SELECTORS[signature] + padLeft(address, 32);

/** The encoding of a `bytes[]` value: length, offsets, then each bytes value. */
const encodeBytesArray = items => {
  const tails = items.map(encodeBytesTail);
  let offset = 32 * items.length;
  const offsets = tails.map(t => {
    const o = word(offset);
    offset += t.length / 2;
    return o;
  });
  return word(items.length) + offsets.join("") + tails.join("");
};

/** ERC725X execute(operationType, target, value, data). */
export const abiEncodeExecute = ({ op, to, value, data }) =>
  SELECTORS["execute(uint256,address,uint256,bytes)"] + word(op) + padLeft(to, 32) + word(value) + word(128) + encodeBytesTail(data);

/** ERC725X executeBatch(operationTypes, targets, values, datas). */
export const abiEncodeExecuteBatch = calls => {
  const ops = word(calls.length) + calls.map(c => word(c.op)).join("");
  const targets = word(calls.length) + calls.map(c => padLeft(c.to, 32)).join("");
  const values = word(calls.length) + calls.map(c => word(c.value)).join("");
  const datas = encodeBytesArray(calls.map(c => c.data));
  const parts = [ops, targets, values, datas];
  let offset = 32 * parts.length;
  const head = parts.map(part => {
    const o = word(offset);
    offset += part.length / 2;
    return o;
  });
  return SELECTORS["executeBatch(uint256[],address[],uint256[],bytes[])"] + head.join("") + parts.join("");
};

/** LSP0 batchCalls(bytes[]): the profile delegatecalls itself with each entry. */
export const abiEncodeBatchCalls = entries => SELECTORS["batchCalls(bytes[])"] + word(32) + encodeBytesArray(entries);

/** LSP7 transfer(from, to, amount, force, data). */
export const abiEncodeLsp7Transfer = (from, to, amount, force, data = "0x") =>
  SELECTORS["transfer(address,address,uint256,bool,bytes)"] +
  padLeft(from, 32) + padLeft(to, 32) + word(amount) + word(force ? 1 : 0) + word(160) + encodeBytesTail(data);
export const abiEncodeNoArgs = signature => SELECTORS[signature];

export const abiEncodeGetDataBatch = keys =>
  SELECTORS["getDataBatch(bytes32[])"] + word(32) + word(keys.length) + keys.map(k => padLeft(k, 32)).join("");

/** Decodes the `bytes[]` return value of getDataBatch. */
export const abiDecodeBytesArray = hex => {
  const h = strip0x(hex);
  const at = byteOffset => BigInt("0x" + h.slice(byteOffset * 2, byteOffset * 2 + 64));
  const base = Number(at(0));
  const n = Number(at(base));
  const out = [];
  for (let i = 0; i < n; i++) {
    const rel = Number(at(base + 32 + 32 * i));
    const start = base + 32 + rel;
    const len = Number(at(start));
    out.push("0x" + h.slice((start + 32) * 2, (start + 32 + len) * 2));
  }
  return out;
};

// ---------------------------------------------------------------------------
// State model: a plain map of lowercase key -> lowercase hex value
// ---------------------------------------------------------------------------

export const getValue = (kv, key) => {
  const v = kv[lc(key)];
  return isEmpty(v) ? "0x" : lc(v);
};

/** Reads the AddressPermissions[] array from a key/value map. */
export const readArray = kv => {
  const raw = getValue(kv, ARRAY_LENGTH_KEY);
  const errors = [];
  let length = 0;
  if (raw !== "0x") {
    if (byteLength(raw) !== 16) errors.push(`length value is ${byteLength(raw)} bytes, expected 16`);
    length = Number(BigInt(raw));
  }
  const entries = [];
  for (let i = 0; i < length; i++) {
    const v = getValue(kv, arrayIndexKey(i));
    entries.push({ index: i, raw: v, address: byteLength(v) === 20 ? v : null });
  }
  return { length, lengthRaw: raw, entries, errors };
};

export const controllerData = (kv, address) => {
  const permissionsRaw = getValue(kv, permissionsKey(address));
  return {
    address: lc(address),
    permissionsRaw,
    permissions: byteLength(permissionsRaw) <= 32 ? permissionsFromHex(permissionsRaw) : 0n,
    allowedCallsRaw: getValue(kv, allowedCallsKey(address)),
    allowedDataRaw: getValue(kv, allowedDataKey(address)),
  };
};

/**
 * Every controller the map knows about: the listed ones (in array order) plus
 * any of `extraAddresses` that hold data without being listed.
 */
export const listControllers = (kv, extraAddresses = []) => {
  const array = readArray(kv);
  const out = [];
  const seen = new Set();
  for (const e of array.entries) {
    if (!e.address) {
      out.push({ index: e.index, address: null, raw: e.raw, listed: true, broken: true });
      continue;
    }
    seen.add(e.address);
    out.push({ index: e.index, listed: true, ...controllerData(kv, e.address) });
  }
  for (const a of extraAddresses.map(lc)) {
    if (seen.has(a)) continue;
    const d = controllerData(kv, a);
    if (d.permissionsRaw !== "0x" || d.allowedCallsRaw !== "0x" || d.allowedDataRaw !== "0x") {
      seen.add(a);
      out.push({ index: null, listed: false, ...d });
    }
  }
  return { array, controllers: out };
};

export const applyWrites = (kv, writes) => {
  const next = { ...kv };
  for (const w of writes) next[lc(w.key)] = lc(w.value);
  return next;
};

/** LSP6 array/permission consistency problems in a key/value map. */
export const consistencyProblems = (kv, knownAddresses = []) => {
  const problems = [];
  const { array, controllers } = listControllers(kv, knownAddresses);
  problems.push(...array.errors.map(m => ({ code: "array-length-format", message: m })));
  const seen = new Set();
  for (const e of array.entries) {
    if (!e.address) problems.push({ code: "array-hole", message: `AddressPermissions[${e.index}] is ${e.raw}, expected a 20-byte address` });
    else if (seen.has(e.address)) problems.push({ code: "array-duplicate", message: `${e.address} listed twice` });
    else seen.add(e.address);
  }
  for (const [key, value] of Object.entries(kv)) {
    const c = classifyKey(key);
    if (c.type === "arrayIndex" && c.index >= array.length && !isEmpty(value)) {
      problems.push({ code: "array-stale-index", message: `AddressPermissions[${c.index}] holds ${value} beyond length ${array.length}` });
    }
  }
  for (const c of controllers) {
    if (!c.address) continue;
    if (c.listed && c.permissions === 0n) problems.push({ code: "listed-without-permissions", message: `${c.address} is listed but has no permissions` });
    if (!c.listed && c.permissions !== 0n) problems.push({ code: "unlisted-with-permissions", message: `${c.address} has permissions but is not in AddressPermissions[]` });
    if (c.permissions === 0n && (c.allowedCallsRaw !== "0x" || c.allowedDataRaw !== "0x")) {
      problems.push({ code: "orphan-restrictions", message: `${c.address} has AllowedCalls/AllowedData but no permissions` });
    }
  }
  return problems;
};

// ---------------------------------------------------------------------------
// WritePlan: builds an ordered list of setData writes against a working copy
// of the state. Writing the same key twice keeps its first position and its
// last value (setDataBatch writes are independent, so the end state is the
// same).
// ---------------------------------------------------------------------------

export class WritePlan {
  constructor(kv) {
    this.kv = { ...kv };
    this.writes = [];
  }

  get(key) {
    return getValue(this.kv, key);
  }

  set(key, value, label) {
    const k = lc(key);
    const v = lc(value);
    const existing = this.writes.find(w => w.key === k);
    if (existing) {
      existing.value = v;
      if (label) existing.label = label;
    } else {
      this.writes.push({ key: k, value: v, label: label ?? describeKey(k) });
    }
    this.kv[k] = v;
    return this;
  }

  arrayLength() {
    const raw = this.get(ARRAY_LENGTH_KEY);
    return raw === "0x" ? 0 : Number(BigInt(raw));
  }

  indexOf(address) {
    const len = this.arrayLength();
    for (let i = 0; i < len; i++) if (sameAddress(this.get(arrayIndexKey(i)), address)) return i;
    return -1;
  }

  permissionsOf(address) {
    return permissionsFromHex(this.get(permissionsKey(address)));
  }

  pushToArray(address) {
    if (this.indexOf(address) >= 0) throw new Error(`${address} is already listed`);
    const len = this.arrayLength();
    this.set(ARRAY_LENGTH_KEY, uint128(len + 1), `AddressPermissions[] length ${len} → ${len + 1}`);
    this.set(arrayIndexKey(len), lc(address), `AddressPermissions[${len}] = ${lc(address)}`);
    return this;
  }

  /** LSP6 array removal: move the last entry into the gap, clear the last slot, decrement the length. */
  removeFromArray(address) {
    const i = this.indexOf(address);
    if (i < 0) throw new Error(`${address} is not listed`);
    const len = this.arrayLength();
    const last = len - 1;
    if (i !== last) {
      const moved = this.get(arrayIndexKey(last));
      this.set(arrayIndexKey(i), moved, `AddressPermissions[${i}] = ${moved} (moved from index ${last})`);
    }
    this.set(arrayIndexKey(last), "0x", `AddressPermissions[${last}] cleared`);
    this.set(ARRAY_LENGTH_KEY, uint128(len - 1), `AddressPermissions[] length ${len} → ${len - 1}`);
    return this;
  }

  setPermissions(address, bits, note) {
    const names = permissionNames(bits);
    this.set(permissionsKey(address), permissionsHex(bits),
      `Permissions of ${lc(address)} = ${names.length ? names.join(", ") : "none"}${note ? ` (${note})` : ""}`);
    return this;
  }

  setPermissionsRaw(address, value, label) {
    return this.set(permissionsKey(address), value, label ?? `Permissions of ${lc(address)} = ${value}`);
  }

  setAllowedCalls(address, entries) {
    return this.set(allowedCallsKey(address), encodeAllowedCalls(entries),
      entries.length ? `AllowedCalls of ${lc(address)}: ${entries.length} entr${entries.length === 1 ? "y" : "ies"}` : `AllowedCalls of ${lc(address)} cleared`);
  }

  setAllowedCallsRaw(address, value, label) {
    return this.set(allowedCallsKey(address), value, label);
  }

  setAllowedData(address, keys) {
    return this.set(allowedDataKey(address), encodeAllowedDataKeys(keys),
      keys.length ? `AllowedERC725YDataKeys of ${lc(address)}: ${keys.length} key(s)` : `AllowedERC725YDataKeys of ${lc(address)} cleared`);
  }

  setAllowedDataRaw(address, value, label) {
    return this.set(allowedDataKey(address), value, label);
  }

  /** Adds a controller: array length, array entry, then its permission keys. */
  addController(address, bits, { allowedCalls, allowedData } = {}) {
    this.pushToArray(address);
    this.setPermissions(address, bits);
    if (allowedCalls) this.setAllowedCalls(address, allowedCalls);
    if (allowedData) this.setAllowedData(address, allowedData);
    return this;
  }

  /** Clears Permissions (to 0x) and any AllowedCalls/AllowedData that are set. */
  clearControllerKeys(address) {
    this.set(permissionsKey(address), "0x", `Permissions of ${lc(address)} cleared (0x)`);
    if (this.get(allowedCallsKey(address)) !== "0x") this.set(allowedCallsKey(address), "0x", `AllowedCalls of ${lc(address)} cleared (0x)`);
    if (this.get(allowedDataKey(address)) !== "0x") this.set(allowedDataKey(address), "0x", `AllowedERC725YDataKeys of ${lc(address)} cleared (0x)`);
    return this;
  }

  /**
   * Full LSP6 removal. `order: "keysFirst"` (default) writes the permission
   * keys before the array keys, like the app's own builder expects;
   * `"arrayFirst"` writes the array keys first.
   */
  removeController(address, { order = "keysFirst" } = {}) {
    if (order === "arrayFirst") {
      this.removeFromArray(address);
      this.clearControllerKeys(address);
    } else {
      this.clearControllerKeys(address);
      this.removeFromArray(address);
    }
    return this;
  }
}

// ---------------------------------------------------------------------------
// Transaction encoding
// ---------------------------------------------------------------------------

/**
 * Calldata for a built scenario. `built.call` is one of setData,
 * setDataBatch, transferOwnership, renounceOwnership, executeBatch (with
 * `built.calls`) and batchCalls (with `built.entries`).
 */
export const encodeCall = built => {
  switch (built.call) {
    case "setData":
      if (built.writes.length !== 1) throw new Error("setData needs exactly one write");
      return abiEncodeSetData(built.writes[0].key, built.writes[0].value);
    case "setDataBatch":
      return abiEncodeSetDataBatch(built.writes.map(w => w.key), built.writes.map(w => w.value));
    case "transferOwnership":
      return abiEncodeAddressCall("transferOwnership(address)", built.newOwner);
    case "renounceOwnership":
      return abiEncodeNoArgs("renounceOwnership()");
    case "executeBatch":
      return abiEncodeExecuteBatch(built.calls);
    case "batchCalls":
      return abiEncodeBatchCalls(built.entries.map(encodeBatchEntry));
    default:
      throw new Error(`unknown call ${built.call}`);
  }
};

/** One batchCalls entry: an `execute` of a call, a `setData` of one write, or a setDataBatch of writes. */
export const encodeBatchEntry = entry => {
  if (entry.kind === "execute") return abiEncodeExecute(entry.call);
  if (entry.kind === "setData") {
    if (entry.writes.length !== 1) throw new Error("a setData entry needs exactly one write");
    return abiEncodeSetData(entry.writes[0].key, entry.writes[0].value);
  }
  return abiEncodeSetDataBatch(entry.writes.map(w => w.key), entry.writes.map(w => w.value));
};

/** The eth_sendTransaction params object the app expects: from = to = the UP, data = UP calldata. */
export const buildTxRequest = (upAddress, built) => ({
  from: upAddress,
  to: upAddress,
  data: encodeCall(built),
});
