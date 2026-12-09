# LSP6 controller transaction scenarios

86 scenarios. Each one sends a single transaction from the connected Universal Profile to itself (on LUKSO Testnet the
test profile; on LUKSO Mainnet any profile), so the wallet shows its transaction confirmation window. IDs are stable. C01–C23 follow
LSP6 bit order (CHANGEOWNER 0x1 … EXECUTE_RELAY_CALL 0x400000).

| Group | Count | Safety |
|---|---|---|
| A Add controller | 9 | SAFE TO SIGN (disposable-1/-2 only) |
| B Remove controller | 7 | B01, B02, B05, B06, B07 SAFE; B03, B04 REJECT ONLY |
| C Grant one permission (existing controller) | 23 | REJECT ONLY |
| D Revoke / replace (existing controller) | 5 | REJECT ONLY |
| E AllowedCalls | 10 | SAFE if disposable-1 exists on-chain at send time, else REJECT ONLY |
| F AllowedERC725YDataKeys | 4 | same as E |
| G Combined / batch | 6 | G01–G05 dynamic (SAFE only when they touch disposables), G06 REJECT ONLY |
| H Dangerous / edge cases | 11 | REJECT ONLY |
| I Related permission-gated keys | 5 | REJECT ONLY |
| K Batch requests (step-through confirmation) | 6 | K01, K03 SAFE on Testnet (0.0001 LYXt each), REJECT ONLY on Mainnet; K04–K08 REJECT ONLY |

**LUKSO Mainnet** (chain 42) uses the same scenarios and the same rule: SAFE TO SIGN only for transactions that touch
nothing but the disposable controllers. K01 and K03 would move real LYX there, so they are REJECT ONLY on Mainnet (and on
any chain other than LUKSO Testnet): `catalog.js` downgrades them and `verifyBatchSafe` accepts a batch only on Testnet;
`npm run check` asserts both.

**Generic permission editor** (“Requested permissions”, top of the page): not a numbered scenario. It writes
`AddressPermissions:Permissions:<address>` for any address (`setData`), or, for an address that is not in
`AddressPermissions[]` yet and “add as new controller” ticked, `setDataBatch` of the new array length, the new index and
the permissions. It is SAFE TO SIGN only for disposable-1/-2; everything else is REJECT ONLY. Presets are applied to the
on-chain value: CALL → SUPER_CALL, SUPER_CALL → CALL, TRANSFERVALUE → SUPER_TRANSFERVALUE, SUPER_TRANSFERVALUE →
TRANSFERVALUE, swap all four (CALL ↔ SUPER_CALL and TRANSFERVALUE ↔ SUPER_TRANSFERVALUE), drop CALL and SUPER_CALL,
toggle ERC4337_PERMISSION (bit 23), toggle the unnamed bit 30, unchanged.

**SAFE TO SIGN** means the transaction touches only the disposable controllers
(`disposable-1` = `0xe9064d9Db501531EE4D7B962F4fe325217D07832`, `disposable-2` = `0xa3336768645b0C39fD66CCc63BbAb3DCF91B7cCE`,
the last 20 bytes of `keccak256("controller-tx-demo/disposable-N")`; nobody holds a key for them). The page checks
this itself before showing the badge (`verifySafe` in `catalog.js`): if a SAFE scenario would touch anything else, it
is shown as REJECT ONLY. At send time the page reads the state again. If a scenario that was shown as SAFE is now
REJECT ONLY, the page stops and asks the tester to press Send again.
**REJECT ONLY** means it touches an existing controller, profile data or ownership. Look at the screen, then reject it in the app.

The "existing controller" is the controller picked in the page's target dropdown. By default it is index 0
(`0x7870…500D` on the test profile). The page never picks index 1 by default. Values are always computed from the
live on-chain value (grant = old | bit, revoke = old & ~bit).

## How the request reaches the confirmation window

- `eth_sendTransaction` with `{ from: UP, to: UP, data }` (`src/browse/utils/webViewUtils.ts` → `handleProviderRequestLogic`).
  `from` must equal the connected profile (`getAddress(from) !== profile.address` is rejected with `invalidParams`). `value`
  and `gas*` are optional (`Transaction.fromJson` defaults them to `0x`), so the page sends neither.
- `TransactionApprovalService.prepareTransactionForApproval` → `TransactionDecoderService.decodeTransaction`. For
  `setData`/`setDataBatch` the keys are decoded with the erc725.js schemas (`decodeERC725Keys`), and then the first
  matching resolver from `createTransactionDataResolvers` sets the transaction type:
  `LSP3Profile` → `RemoveController` → `AddToControllerList` (only app-built "Fix it") → `PermissionReduction` →
  `RemoveProfile` → `AddressPermissions` (generic) → token resolvers.
- The RPC message strategy for all permission transactions is `GenericRpcMessageStrategy` (`SetDataRpcStrategy` only handles LSP3).
- `TransactionDetailsContent` → `resolveTransactionDetails` (rules in order: removeProfile, controllerRemoval,
  controllerListing, permissionReduction, permissionsUpdate, profileUpdate, …, otherwise contractExecution) picks the view
  in `PermissionDetails.tsx`. `TransactionDetails.tsx` picks the slider:
  `RemoveProfileSliderButton` (removeProfile), `RemoveControllerSliderButton` (RemoveControllerTransaction),
  `DangerousActionSliderButton` (PermissionReductionTransaction), otherwise `LUKSOSliderButton`.

### Expected UI codes

| Code | Confirmation UI |
|---|---|
| `ADD` | PermissionsUpdateView, header "Add controller" (when an `AddressPermissions[]` element names the controller), one ControllerChange per controller: permissions diff against on-chain (`useCurrentPermissions`), AllowedCalls / AllowedData lists, high-risk notice. Two-stage slider (DangerousActionSliderButton): adding a controller always takes two slides. |
| `UPDATE` | PermissionsUpdateView, header "Update permissions", Added / Removed lists against on-chain, "show final permissions" toggle. Two-stage slider when it adds an admin bit (CHANGEOWNER, ADDCONTROLLER, EDITPERMISSIONS, ADD/CHANGEEXTENSIONS, (SUPER_)DELEGATECALL) or any SUPER_ bit except SUPER_STATICCALL; otherwise the normal slider. |
| `ALLOWED` | PermissionsUpdateView "Update permissions" with only the AllowedCalls or AllowedERC725YDataKeys list (no permissions section). Normal slider. |
| `REDUCTION` | ControllerRemovalView in permissionReduction mode: "Remove permissions", warning notice (danger if the value is cleared), DangerousActionSliderButton (slide twice). |
| `REMOVE` | ControllerRemovalView in controllerRemoval mode: "Remove controller", description + access warning, "Other controllers" section, RemoveControllerSliderButton (slide twice). |
| `REMOVE_PROFILE` | RemoveProfileView: acknowledgement checkbox + RemoveProfileSliderButton. Only when the removed controller is this device's controller. |
| `GENERIC` | ContractExecutionView: generic contract call with the decoded method and parameters. |

## Most important "app may not render this well" notes (from reading the code, not yet seen on screen)

1. **Removal detection depends on key order and on the app cache.** `RemoveControllerTransactionDataResolver.findRemovalByShape`
   requires the *first* decoded value to be the cleared `Permissions` key, and requires the controller to be in the app's cached
   profile controllers (`findProfileController`). A valid LSP6 removal written in a different order (B05) is shown as
   "Remove permissions". A removal of a controller the cache does not know yet (B01 right after A01) falls back to the generic
   "Update permissions" view, with the normal slider.
2. **The high-risk notice uses the final permission set, not the change.** `grantsHighRiskPermissions` uses the permissions
   the controller *ends up with*. Every C/D edit of index 0 (which already holds SUPER_SETDATA) or index 1 therefore shows the
   danger banner, even C21 "grant ENCRYPT". The reverse also holds: REENTRANCY (H03, C08), ADD/CHANGEEXTENSIONS,
   ADD/CHANGEUNIVERSALRECEIVERDELEGATE, SUPER_STATICCALL and DEPLOY are not in `HIGH_RISK_PERMISSIONS`.
3. **Synthetic `ALL_PERMISSIONS` row.** `ERC725.decodePermissions` (erc725.js 0.28.2) returns an extra `ALL_PERMISSIONS: true`
   flag for any value that contains `0x7f3f7f`. `decodeEnabledPermissions` passes it through, so A03, A08 and D05 are expected to
   list an untranslated, icon-less "ALL_PERMISSIONS" row. For A08 that row is misleading, because REENTRANCY, SUPER_DELEGATECALL
   and DELEGATECALL are not granted.
4. **AllowedCalls / AllowedData have no diff and no risk signal.** Only the new value is listed. Clearing (E10, F04),
   widening to a full wildcard (E09) or DELEGATECALL entries (E06) are not compared with the current value and not flagged.
   Selectors and interface ids are raw hex. Data-key prefixes (F02, F03, A05, A06) are not schema keys, so they show as raw hex
   with nothing saying they are prefixes.
5. **Malformed values.** For a 28-byte or truncated AllowedCalls entry (H06, H08) or a 33-byte data key (H09) the app falls back to
   the raw hex value (`allowedCalls === undefined` → `RawValue`). That is acceptable, but nothing says the value is invalid, and the
   KeyManager would revert (gas estimation may fail first). A 2-byte Permissions value (H10, `0x0400`) is decoded by erc725.js as
   SUPER_CALL, so the app shows a valid-looking permission set for a value the KeyManager rejects.
6. **Ownership and related keys have no dedicated UI.** `transferOwnership` (H07), `renounceOwnership` (H11), LSP17 extensions
   (I01, I02, I05) and LSP1 delegates (I03, I04) have no resolver and no details rule, so they are shown as a generic contract call
   with no warning. G06 (a permission edit plus an LSP17 key) shows the extra key only as raw "Other data changes".
7. **Several controllers in one batch.** The header stays singular ("Add controller", A07). `PermissionReduction` names only the
   *first* reduced controller (G02). In G03 (remove one controller, add another) the added controller only appears under
   "Other controllers" and is not called an addition. B02's clearing of the removed controller's AllowedCalls/AllowedData is not
   shown at all.
8. **Unlisted controllers.** A permissions-only add (A09) has no array write, so `addsController` is false and the header says
   "Update permissions" for a brand-new controller. A permissions-only removal of a listed controller (B04) is shown as
   "Remove permissions" rather than an incomplete removal, and the leftover array entry is not mentioned.
9. **This device's controller (index 1).** H05 should go through `RemoveProfileTransactionDataResolver` (acknowledgement +
   double slide) only if index 1 really is this device's controller. A partial reduction of the device controller (H04) is a normal
   "Remove permissions". Only a full clear of the device controller is special-cased.

## Suggested order on the simulator

Rejecting every request leaves the profile untouched, so screenshots can be taken in any order. To also capture the
removal screens (B01, B02, B05, B06, B07) and the SAFE variants of E/F/G, sign the following SAFE scenarios on testnet in this order.
Press **Re-read state** after each one is mined.

1. A01 (sign) → E01–E10, F01–F04, G01, G04, G05 are now SAFE and B01/B05 become available. Sign B01 (or B05) to remove it.
2. A06 (sign) → B02 becomes available. Sign it to remove disposable-1 again.
3. A07 (sign) → G02 is SAFE. Then sign B01 and B07 to clean up.
4. A01 (sign) → G03 is SAFE (removes disposable-1, adds disposable-2). Then sign B07.
5. A09 (sign) → B06 becomes available. Sign it to clean up.

The A scenarios are only available while their disposable controller does not exist. The page explains which
scenario to sign first whenever one is unavailable.

## Scenario list

### A · Add controller

Adds a disposable controller (no private key exists for it). Safe to sign.

| ID | Title | What is sent | Safety | Expected UI | App may not render this well / notes |
|---|---|---|---|---|---|
| A01 | Add controller with one permission (SIGN) | Lists disposable-1 in AddressPermissions[] and gives it SIGN only. | **SAFE TO SIGN** | `ADD` | Baseline add screen to compare the others with. |
| A02 | Add controller with a typical dApp set | SUPER_SETDATA, SETDATA, SIGN, EXECUTE_RELAY_CALL for disposable-1. | **SAFE TO SIGN** | `ADD` | High-risk notice expected (SUPER_SETDATA is in HIGH_RISK_PERMISSIONS). |
| A03 | Add controller with all 23 permissions | Every LSP6 bit (0x7fffff) for disposable-1. | **SAFE TO SIGN** | `ADD` | erc725.js decodePermissions also reports a synthetic ALL_PERMISSIONS flag, so the list should show an extra raw “ALL_PERMISSIONS” row (no icon, no translation). Long list: check scrolling. |
| A04 | Add controller with CALL + AllowedCalls | CALL, restricted to one contract and the LSP7 transfer function. | **SAFE TO SIGN** | `ADD` | The selector is shown as raw 0x760d9bba (no function-name lookup) next to the contract address. |
| A05 | Add controller with SETDATA + AllowedERC725YDataKeys | SETDATA, restricted to LSP3Profile and the LSP5ReceivedAssetsMap prefix. | **SAFE TO SIGN** | `ADD` | Prefixes are not schema keys: the app's dataKeyName() can't name them, so the 12-byte prefix is shown as raw hex. |
| A06 | Add controller with permissions + AllowedCalls + AllowedData | CALL, SETDATA, SIGN with 2 AllowedCalls entries and 2 AllowedData keys, one batch. | **SAFE TO SIGN** | `ADD` | Long screen: permissions + 2 allowed calls + 2 data keys (the LSP12 prefix is raw hex). |
| A07 | Add two controllers in one batch | disposable-1 (SIGN) and disposable-2 (SETDATA, SIGN) in one setDataBatch. | **SAFE TO SIGN** | `ADD` | Header stays singular (“Add controller”) with two controller blocks. |
| A08 | Add controller with LSP6 ALL_PERMISSIONS constant | The 0x7f3f7f constant: everything except REENTRANCY, SUPER_DELEGATECALL, DELEGATECALL. | **SAFE TO SIGN** | `ADD` | Compare with A03. erc725.js still reports the synthetic ALL_PERMISSIONS flag for 0x7f3f7f, so an “ALL_PERMISSIONS” row is likely shown although REENTRANCY, SUPER_DELEGATECALL and DELEGATECALL are missing. |
| A09 | Give permissions without listing (unlisted controller) | Writes only Permissions:<disposable-1> = SIGN; AddressPermissions[] is not touched. | **SAFE TO SIGN** | `UPDATE` | No array write → addsController=false, so the header says “Update permissions” though a new controller appears. The KeyManager honours it anyway. |

### B · Remove controller

Full LSP6 removal and incomplete variants.

| ID | Title | What is sent | Safety | Expected UI | App may not render this well / notes |
|---|---|---|---|---|---|
| B01 | Remove disposable-1 (full LSP6 procedure) | Clears Permissions (+ AllowedCalls/AllowedData if set), moves the last entry into its slot, clears the last slot, decrements the length. | **SAFE TO SIGN** | `REMOVE` | RemoveControllerTransactionDataResolver needs the controller in the app's cached controller list; right after A01 the cache may be stale; then it falls back to “Update permissions” listing the lost permissions (no removal slider). |
| B02 | Remove a disposable controller that has AllowedCalls/AllowedData | Same as B01 but the controller has restrictions, so they are cleared too. | **SAFE TO SIGN** | `REMOVE` | The AllowedCalls/AllowedData clears of the removed controller are not shown (otherChanges excludes the removed controller). |
| B03 | Remove the existing controller (full procedure) | Full LSP6 removal of the selected existing controller (default index 0). | **REJECT ONLY** | `REMOVE` | Two-stage “Remove controller” slider expected; the name comes from the app's cached controller (customName). |
| B04 | Permissions-only removal (incomplete) | Sets Permissions of the existing controller to 0x but leaves it in AddressPermissions[]. | **REJECT ONLY** | `REDUCTION` | Not recognised as a removal (no array write for a listed controller): shown as “Remove permissions” (full clear, danger notice). |
| B05 | Remove disposable-1 with array keys written first | Same writes as B01, but AddressPermissions[] keys come before the Permissions key. | **SAFE TO SIGN** | `REDUCTION` | RemoveController resolver requires the FIRST decoded value to be the cleared Permissions key, so a valid removal in another key order is likely shown as “Remove permissions”, not “Remove controller”. |
| B06 | Remove an unlisted disposable-1 | disposable-1 has permissions but no array entry (after A09): clears its keys only. | **SAFE TO SIGN** | `REMOVE` | Resolver accepts this as removal only if the cached controller has isListed === false; otherwise “Remove permissions”. |
| B07 | Remove disposable-2 (full LSP6 procedure) | Same procedure as B01 for disposable-2 (cleanup after A07/G03). | **SAFE TO SIGN** | `REMOVE` | Same resolver conditions as B01. |

### C · Grant one permission (existing controller)

One scenario per LSP6 bit, in LSP6 order. Always reject.

| ID | Title | What is sent | Safety | Expected UI | App may not render this well / notes |
|---|---|---|---|---|---|
| C01 | Grant CHANGEOWNER | Existing controller: Permissions = old \| CHANGEOWNER (0x1). | **REJECT ONLY** | `UPDATE` | CHANGEOWNER is in the app's HIGH_RISK_PERMISSIONS list. |
| C02 | Grant ADDCONTROLLER | Existing controller: Permissions = old \| ADDCONTROLLER (0x2). | **REJECT ONLY** | `UPDATE` | ADDCONTROLLER is in the app's HIGH_RISK_PERMISSIONS list. |
| C03 | Grant EDITPERMISSIONS | Existing controller: Permissions = old \| EDITPERMISSIONS (0x4). | **REJECT ONLY** | `UPDATE` | EDITPERMISSIONS is in the app's HIGH_RISK_PERMISSIONS list. |
| C04 | Grant ADDEXTENSIONS | Existing controller: Permissions = old \| ADDEXTENSIONS (0x8). | **REJECT ONLY** | `UPDATE` | ADDEXTENSIONS is not in HIGH_RISK_PERMISSIONS; any danger notice comes from the permissions the controller already holds (e.g. SUPER_SETDATA on index 0). |
| C05 | Grant CHANGEEXTENSIONS | Existing controller: Permissions = old \| CHANGEEXTENSIONS (0x10). | **REJECT ONLY** | `UPDATE` | CHANGEEXTENSIONS is not in HIGH_RISK_PERMISSIONS; any danger notice comes from the permissions the controller already holds (e.g. SUPER_SETDATA on index 0). |
| C06 | Grant ADDUNIVERSALRECEIVERDELEGATE | Existing controller: Permissions = old \| ADDUNIVERSALRECEIVERDELEGATE (0x20). | **REJECT ONLY** | `UPDATE` | ADDUNIVERSALRECEIVERDELEGATE is not in HIGH_RISK_PERMISSIONS; any danger notice comes from the permissions the controller already holds (e.g. SUPER_SETDATA on index 0). |
| C07 | Grant CHANGEUNIVERSALRECEIVERDELEGATE | Existing controller: Permissions = old \| CHANGEUNIVERSALRECEIVERDELEGATE (0x40). | **REJECT ONLY** | `UPDATE` | CHANGEUNIVERSALRECEIVERDELEGATE is not in HIGH_RISK_PERMISSIONS; any danger notice comes from the permissions the controller already holds (e.g. SUPER_SETDATA on index 0). |
| C08 | Grant REENTRANCY | Existing controller: Permissions = old \| REENTRANCY (0x80). | **REJECT ONLY** | `UPDATE` | REENTRANCY is not in HIGH_RISK_PERMISSIONS; any danger notice comes from the permissions the controller already holds (e.g. SUPER_SETDATA on index 0). |
| C09 | Grant SUPER_TRANSFERVALUE | Existing controller: Permissions = old \| SUPER_TRANSFERVALUE (0x100). | **REJECT ONLY** | `UPDATE` | SUPER_TRANSFERVALUE is in the app's HIGH_RISK_PERMISSIONS list. |
| C10 | Grant TRANSFERVALUE | Existing controller: Permissions = old \| TRANSFERVALUE (0x200). | **REJECT ONLY** | `UPDATE` | TRANSFERVALUE is not in HIGH_RISK_PERMISSIONS; any danger notice comes from the permissions the controller already holds (e.g. SUPER_SETDATA on index 0). |
| C11 | Grant SUPER_CALL | Existing controller: Permissions = old \| SUPER_CALL (0x400). | **REJECT ONLY** | `UPDATE` | SUPER_CALL is in the app's HIGH_RISK_PERMISSIONS list. |
| C12 | Grant CALL | Existing controller: Permissions = old \| CALL (0x800). | **REJECT ONLY** | `UPDATE` | CALL is not in HIGH_RISK_PERMISSIONS; any danger notice comes from the permissions the controller already holds (e.g. SUPER_SETDATA on index 0). |
| C13 | Grant SUPER_STATICCALL | Existing controller: Permissions = old \| SUPER_STATICCALL (0x1000). | **REJECT ONLY** | `UPDATE` | SUPER_STATICCALL is not in HIGH_RISK_PERMISSIONS; any danger notice comes from the permissions the controller already holds (e.g. SUPER_SETDATA on index 0). |
| C14 | Grant STATICCALL | Existing controller: Permissions = old \| STATICCALL (0x2000). | **REJECT ONLY** | `UPDATE` | STATICCALL is not in HIGH_RISK_PERMISSIONS; any danger notice comes from the permissions the controller already holds (e.g. SUPER_SETDATA on index 0). |
| C15 | Grant SUPER_DELEGATECALL | Existing controller: Permissions = old \| SUPER_DELEGATECALL (0x4000). | **REJECT ONLY** | `UPDATE` | SUPER_DELEGATECALL is in the app's HIGH_RISK_PERMISSIONS list. |
| C16 | Grant DELEGATECALL | Existing controller: Permissions = old \| DELEGATECALL (0x8000). | **REJECT ONLY** | `UPDATE` | DELEGATECALL is in the app's HIGH_RISK_PERMISSIONS list. |
| C17 | Grant DEPLOY | Existing controller: Permissions = old \| DEPLOY (0x10000). | **REJECT ONLY** | `UPDATE` | DEPLOY is not in HIGH_RISK_PERMISSIONS; any danger notice comes from the permissions the controller already holds (e.g. SUPER_SETDATA on index 0). |
| C18 | Grant SUPER_SETDATA | Existing controller: Permissions = old \| SUPER_SETDATA (0x20000). | **REJECT ONLY** | `UPDATE` | SUPER_SETDATA is in the app's HIGH_RISK_PERMISSIONS list. |
| C19 | Grant SETDATA | Existing controller: Permissions = old \| SETDATA (0x40000). | **REJECT ONLY** | `UPDATE` | SETDATA is not in HIGH_RISK_PERMISSIONS; any danger notice comes from the permissions the controller already holds (e.g. SUPER_SETDATA on index 0). |
| C20 | Grant ENCRYPT | Existing controller: Permissions = old \| ENCRYPT (0x80000). | **REJECT ONLY** | `UPDATE` | ENCRYPT is not in HIGH_RISK_PERMISSIONS; any danger notice comes from the permissions the controller already holds (e.g. SUPER_SETDATA on index 0). |
| C21 | Grant DECRYPT | Existing controller: Permissions = old \| DECRYPT (0x100000). | **REJECT ONLY** | `UPDATE` | DECRYPT is not in HIGH_RISK_PERMISSIONS; any danger notice comes from the permissions the controller already holds (e.g. SUPER_SETDATA on index 0). |
| C22 | Grant SIGN | Existing controller: Permissions = old \| SIGN (0x200000). | **REJECT ONLY** | `UPDATE` | SIGN is not in HIGH_RISK_PERMISSIONS; any danger notice comes from the permissions the controller already holds (e.g. SUPER_SETDATA on index 0). |
| C23 | Grant EXECUTE_RELAY_CALL | Existing controller: Permissions = old \| EXECUTE_RELAY_CALL (0x400000). | **REJECT ONLY** | `UPDATE` | EXECUTE_RELAY_CALL is not in HIGH_RISK_PERMISSIONS; any danger notice comes from the permissions the controller already holds (e.g. SUPER_SETDATA on index 0). |

### D · Revoke / replace permissions (existing controller)

Bit math from the live value. Always reject.

| ID | Title | What is sent | Safety | Expected UI | App may not render this well / notes |
|---|---|---|---|---|---|
| D01 | Revoke one regular permission | Removes the first non-SUPER permission the controller holds (LSP6 order). | **REJECT ONLY** | `REDUCTION` | Partial reduction is detected from the app's cached controller permissions, not from the chain. |
| D02 | Revoke a SUPER_ permission | Removes the first SUPER_ permission the controller holds. | **REJECT ONLY** | `REDUCTION` | SUPER_ permissions show the base name + “Unrestricted” tag, so removing SUPER_SETDATA while SETDATA stays reads like removing “Set data”. |
| D03 | Revoke all but SIGN | Permissions = SIGN only. | **REJECT ONLY** | `REDUCTION` | All removed permissions are listed with the warning notice; on index 0 this drops SUPER_SETDATA, SETDATA, DECRYPT. |
| D04 | Replace the whole set (some added, some removed) | Drops the first two held permissions and adds the first two missing of ENCRYPT, STATICCALL, EXECUTE_RELAY_CALL, DEPLOY, TRANSFERVALUE, CALL. | **REJECT ONLY** | `REDUCTION` | The reduction view also lists what is added (ControllerChange without controller header). |
| D05 | Set to all 23 permissions | Permissions = 0x7fffff. | **REJECT ONLY** | `UPDATE` | Extra “ALL_PERMISSIONS” row expected (see A03). |

### E · AllowedCalls

On disposable-1 when it exists on-chain (safe), otherwise on the existing controller (reject).

| ID | Title | What is sent | Safety | Expected UI | App may not render this well / notes |
|---|---|---|---|---|---|
| E01 | CALL to one contract, any function | One entry: CALL → target contract, any interface, any function. | SAFE if disposable-1 exists, else REJECT ONLY | `ALLOWED` | Allowed calls are listed as the new value only; no diff against the current AllowedCalls. |
| E02 | One contract + one function (LSP7 transfer) | One entry: CALL → target contract, selector 0x760d9bba. | SAFE if disposable-1 exists, else REJECT ONLY | `ALLOWED` | Allowed calls are listed as the new value only; no diff against the current AllowedCalls. |
| E03 | Restrict by interface (LSP7) for any address | One entry: CALL → any address supporting LSP7 (0xc52d6008), any function. | SAFE if disposable-1 exists, else REJECT ONLY | `ALLOWED` | Address column shows “any contract” with the interface id; no human name for 0xc52d6008. |
| E04 | TRANSFERVALUE to one address only | One entry: VALUE → recipient address. | SAFE if disposable-1 exists, else REJECT ONLY | `ALLOWED` | Allowed calls are listed as the new value only; no diff against the current AllowedCalls. |
| E05 | STATICCALL only | One entry: STATICCALL → target contract. | SAFE if disposable-1 exists, else REJECT ONLY | `ALLOWED` | Allowed calls are listed as the new value only; no diff against the current AllowedCalls. |
| E06 | DELEGATECALL to one address | One entry: DELEGATECALL → delegate address. | SAFE if disposable-1 exists, else REJECT ONLY | `ALLOWED` | DELEGATECALL restriction is not flagged as risky in the AllowedCalls list. |
| E07 | Combined call types in one entry (VALUE+CALL) | One entry: call types 0x3 → target contract. | SAFE if disposable-1 exists, else REJECT ONLY | `ALLOWED` | Allowed calls are listed as the new value only; no diff against the current AllowedCalls. |
| E08 | Three entries | LSP7 transfer on target; LSP8 transfer on any LSP8 contract; VALUE to recipient. | SAFE if disposable-1 exists, else REJECT ONLY | `ALLOWED` | Allowed calls are listed as the new value only; no diff against the current AllowedCalls. |
| E09 | Full wildcard entry | One entry: all call types, any address, any interface, any function. | SAFE if disposable-1 exists, else REJECT ONLY | `ALLOWED` | LSP6 KeyManager rejects calls through an all-wildcard entry (InvalidWhitelistedCall); the app shows it as allowing anything. |
| E10 | Clear AllowedCalls | AllowedCalls = 0x. | SAFE if disposable-1 exists, else REJECT ONLY | `ALLOWED` | Clearing (or widening) AllowedCalls is not compared with the current value and not flagged; the app only says “no allowed calls”. |

### F · AllowedERC725YDataKeys

Same safety rule as E.

| ID | Title | What is sent | Safety | Expected UI | App may not render this well / notes |
|---|---|---|---|---|---|
| F01 | One full key (LSP3Profile) | AllowedERC725YDataKeys = [LSP3Profile]. | SAFE if disposable-1 exists, else REJECT ONLY | `ALLOWED` | Shown by schema name (“LSP3Profile”). |
| F02 | A key prefix (LSP5ReceivedAssets[] index) | AllowedERC725YDataKeys = [16-byte LSP5ReceivedAssets[] index prefix]. | SAFE if disposable-1 exists, else REJECT ONLY | `ALLOWED` | Prefix is not a schema key: shown as raw hex, nothing says it is a prefix. |
| F03 | Several mixed keys and prefixes | LSP3Profile (32 B), LSP5ReceivedAssetsMap prefix (12 B), LSP12IssuedAssets[] index prefix (16 B). | SAFE if disposable-1 exists, else REJECT ONLY | `ALLOWED` | Mixed names and raw hex prefixes; nothing says which entries are prefixes. |
| F04 | Clear AllowedERC725YDataKeys | AllowedERC725YDataKeys = 0x. | SAFE if disposable-1 exists, else REJECT ONLY | `ALLOWED` | Not compared with the current value; shows “no allowed data keys”. |

### G · Combined / batch

Several keys or controllers in one transaction.

| ID | Title | What is sent | Safety | Expected UI | App may not render this well / notes |
|---|---|---|---|---|---|
| G01 | Edit permissions + AllowedCalls + AllowedData of one controller | Permissions = old \| CALL \| SETDATA, one AllowedCalls entry, AllowedData = [LSP3Profile]. | SAFE if disposable-1 exists, else REJECT ONLY | `UPDATE` | One controller block with all three sections; AllowedCalls/AllowedData are not diffed against the current values. |
| G02 | Edit two different controllers in one tx | Toggles ENCRYPT on two controllers (disposable-1 + disposable-2 if both exist, else the existing controller + another one). | SAFE if disposable-1 exists, else REJECT ONLY | `UPDATE` / `REDUCTION` | PermissionReduction picks the FIRST reduced controller for the header; the other controller's grant is listed below it. |
| G03 | Add one controller and remove another in one tx | Removes disposable-1 (or the existing controller) and adds disposable-2, one batch. | SAFE if disposable-1 exists, else REJECT ONLY | `REMOVE` | Removal keys come first, so the header is “Remove controller”; the added disposable-2 only appears under “Other controllers” and is not called an addition. |
| G04 | Permission edit via setData (single key) | Toggles STATICCALL with setData(bytes32,bytes). | SAFE if disposable-1 exists, else REJECT ONLY | `UPDATE` | Compare with G05: should look identical. |
| G05 | Same edit via setDataBatch with one entry | Toggles STATICCALL with setDataBatch([key],[value]). | SAFE if disposable-1 exists, else REJECT ONLY | `UPDATE` | Compare with G04. |
| G06 | Permission edit + unrelated data key | Grants SIGN to the existing controller and sets LSP17Extension:<demo selector> in the same batch. | **REJECT ONLY** | `UPDATE` + other data | Non-permission key is shown as name + raw value under “Other data changes”; ADDEXTENSIONS is not explained. |

### H · Dangerous combinations / edge cases

Always reject.

| ID | Title | What is sent | Safety | Expected UI | App may not render this well / notes |
|---|---|---|---|---|---|
| H01 | Grant SUPER_DELEGATECALL | Existing controller: Permissions = old \| SUPER_DELEGATECALL. | **REJECT ONLY** | `UPDATE` | High-risk notice expected. |
| H02 | Grant CHANGEOWNER + ADDCONTROLLER + EDITPERMISSIONS | Full takeover set on the existing controller. | **REJECT ONLY** | `UPDATE` | One generic high-risk notice; nothing specific to ownership. |
| H03 | Grant REENTRANCY | Existing controller: Permissions = old \| REENTRANCY. | **REJECT ONLY** | `UPDATE` | REENTRANCY is not in HIGH_RISK_PERMISSIONS. |
| H04 | Edit controller index 1 (probably this device) | Revokes ADDCONTROLLER + EDITPERMISSIONS from index 1 (or SIGN if it has neither). | **REJECT ONLY** | `REDUCTION` | Device-controller partial reduction is not special-cased (only a full clear is, via RemoveProfile). |
| H05 | Remove controller index 1 (probably this device) | Full LSP6 removal of the controller at index 1. | **REJECT ONLY** | `REMOVE_PROFILE` | If index 1 is NOT this device's controller the app shows the normal “Remove controller” view instead. |
| H06 | Malformed AllowedCalls (28-byte entry) | Existing controller: AllowedCalls entry with length 0x001c (selector missing). | **REJECT ONLY** | `ALLOWED` | App can't decode it (entries must be 32 bytes) and shows the raw hex. The KeyManager would revert (InvalidEncodedAllowedCalls); gas estimation may fail. |
| H07 | transferOwnership(disposable-1) on the UP | Starts LSP14 ownership transfer of the profile to a throwaway address (CHANGEOWNER path). | **REJECT ONLY** | `GENERIC` | No dedicated ownership UI or danger notice: rendered as a generic contract call. |
| H08 | Truncated AllowedCalls | Existing controller: entry declares 32 bytes but only 10 follow. | **REJECT ONLY** | `ALLOWED` | Raw hex expected; KeyManager would revert. |
| H09 | Malformed AllowedERC725YDataKeys (33-byte entry) | Existing controller: one data-key entry longer than 32 bytes. | **REJECT ONLY** | `ALLOWED` | App requires 1..32-byte entries → raw hex; KeyManager would revert (InvalidEncodedAllowedERC725YDataKeys). |
| H10 | Permissions value with wrong length (2 bytes) | Existing controller: Permissions = 0x0400 instead of 32 bytes. | **REJECT ONLY** | `REDUCTION` | erc725.js decodes 0x0400 as SUPER_CALL, so the app shows a valid-looking permission set (and a reduction of everything else) though the KeyManager would revert. |
| H11 | renounceOwnership() on the UP | Starts the two-step LSP14 renounce of the profile (CHANGEOWNER path). | **REJECT ONLY** | `GENERIC` | No dedicated warning: generic contract call. |

### I · Related permission-gated keys

LSP17 extensions and LSP1 delegates. Always reject.

| ID | Title | What is sent | Safety | Expected UI | App may not render this well / notes |
|---|---|---|---|---|---|
| I01 | Set an LSP17 extension (ADDEXTENSIONS) | LSP17Extension:<controllerTxDemo() 0xf237300f> = extension address. | **REJECT ONLY** | `GENERIC` | No AddressPermissions key → no resolver and no permissions rule: generic contract call; extension semantics not explained. |
| I02 | Change the LSP17 extension (CHANGEEXTENSIONS) | LSP17Extension:<0xf237300f> = another address (a CHANGE only if the key is already set). | **REJECT ONLY** | `GENERIC` | Same generic rendering as I01; ADD vs CHANGE is not distinguished. |
| I03 | Set LSP1UniversalReceiverDelegate | Main universal receiver delegate = throwaway address. | **REJECT ONLY** | `GENERIC` | Replacing the URD changes how the profile reacts to incoming assets; shown as a generic call. |
| I04 | Set a typed LSP1UniversalReceiverDelegate:<typeId> | Delegate for LSP7Tokens_RecipientNotification = throwaway address. | **REJECT ONLY** | `GENERIC` | Generic call; the typeId is not named. |
| I05 | Remove the LSP17 extension (0x) | LSP17Extension:<0xf237300f> = 0x (needs CHANGEEXTENSIONS when set). | **REJECT ONLY** | `GENERIC` | Generic call. |

### K · Batch requests (step-through confirmation)

One request whose calls the app shows one step at a time: a step bar “Step n of N” under “Advanced view”, an intro on
step 1, “Next step →” / “‹ Back” until the last step, and “Slide to confirm all” there. Header, from/to and the fee card
are those of the whole request and stay the same on every step. The request is signed and sent once.
K01 and K03 move real Testnet funds: 0.0001 LYXt (and one LSP7 unit for K01) to `0x8D667eA82Fd5DCaedcd2F206f4Bd6c7677a4Fc67`.
On LUKSO Mainnet they would move real LYX, so there they are **REJECT ONLY** (the card says so).
The profile must hold that much LYXt (and the token) for them to mine; on 2026-12-08 the test profile held 0 LYXt and
listed no LSP5 assets, so fund it first. K01's token is `?lsp7=<address>` (amount `?lsp7Amount=<raw units>`, default 1),
otherwise the profile's first `LSP5ReceivedAssets[]` entry; without either K01 is unavailable.

| ID | Title | What is sent | Safety | Expected UI | App may not render this well / notes |
|---|---|---|---|---|---|
| K01 | UP executeBatch: LYX + LSP7 + contract call (3 steps) | `executeBatch` of 0.0001 LYXt to 0x8D66…Fc67, an LSP7 `transfer` of 1 unit to it (force = true), and `controllerTxDemo()` on the throwaway target contract (no code, does nothing). | SAFE TO SIGN (Testnet); **REJECT ONLY** (Mainnet) | `BATCH`, 3 steps | The relayer stays the payer (one `executeRelayCall` with the whole `executeBatch`). Step 3 is a generic contract call. |
| K03 | Profile batchCalls: two LYX transfers (2 steps, this phone pays) | `batchCalls([execute(CALL, 0x8D66…Fc67, 0.0001 LYXt, 0x), execute(CALL, 0x8D66…Fc67, 0.0001 LYXt, 0x)])`. | SAFE TO SIGN (Testnet); **REJECT ONLY** (Mainnet) | `BATCH`, 2 steps | The Key Manager rejects `batchCalls` in a relay call (`InvalidERC725Function`), so the app locks this phone's wallet as the payer and says so. This phone's controller needs LYXt for the fee. |
| K04 | Profile batchCalls: LYX transfer + add a throwaway controller with CALL | `batchCalls([execute(0.0001 LYXt → 0x8D66…Fc67), setDataBatch(add disposable-1, or -2 when -1 is on-chain, with CALL)])`. | **REJECT ONLY** | `BATCH`, 2 steps | For display only: cancel it. Step 2 is today's “Add controller” view. Adding a controller takes two slides, so “Slide to confirm all” is the two-stage slider here (navy first stage, red once armed). |
| K05 | UP executeBatch: send LYX + follow a profile + contract call (3 steps) | `executeBatch` of 0.01 LYXt to 0x8D66…Fc67, LSP26 `follow(0x8D66…Fc67)` on the Follower System (`0xf01103E5a9909Fc0DBe8166dA7085e0285daDDcA` on Testnet and Mainnet; code and the `follow(address)` selector checked with `eth_getCode` on Testnet on 2026-12-08, code present on Mainnet on 2026-12-09), and `controllerTxDemo()` on the throwaway target contract. | **REJECT ONLY** | `BATCH`, 3 steps | For display only: cancel it. The relayer stays the payer. Step 2 is a call to the Follower System; the app may show it as a generic contract call. |
| K06 | Profile batchCalls: send LYX + update the profile + add a sign-in controller (3 steps) | `batchCalls([execute(0.01 LYXt → 0x8D66…Fc67), setData(LSP3Profile, the profile's CURRENT value), setDataBatch(add disposable-1, or -2 when -1 is on-chain, with SIGN only)])`. The page reads the live LSP3Profile; with none it is unavailable. | **REJECT ONLY** | `BATCH`, 3 steps | For display only: cancel it. This phone pays (the relayer can't run `batchCalls`). Step 2 re-sets the same LSP3Profile value so the app shows its profile-update view. Step 3 is today's “Add controller” view: adding a controller takes two slides, so “Slide to confirm all” is the two-stage slider. |
| K08 | UP executeBatch with 51 calls (blocked) | `executeBatch` of 51 calls to the throwaway target that do nothing. | **REJECT ONLY** | `BLOCKED` | One window, no steps; red notice “This request has 51 steps, too many to review safely.”; confirmation disabled. |
