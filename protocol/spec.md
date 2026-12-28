# Protocol specification

This is the normative behavior of the registry. The compiler
[`abi.json`](abi.json) fixes the public interface; independent
[`vectors.json`](vectors.json) fixes serialized examples.

## Scope

The immutable, permissionless Starknet registry links each Ethereum address to at
most one Starknet account. An account can hold links from many Ethereum addresses.
A link records that the Ethereum key signed for the account and that the account
accepted. It proves neither personal identity nor asset approval, and it gives the
Ethereum key no control of the account.

The registry has no owner, upgrade, asset policy, or backend verifier. It checks
Ethereum secp256k1 key signatures locally. ERC-1271, ERC-6492, messaging, and
contract-wallet policy are out of scope.

The constructor takes no arguments and rejects any chain other than the two below.
The network name is part of the signed message:

```text
SN_MAIN: Starknet mainnet
SN_SEPOLIA: Starknet Sepolia
```

## Signed message

The wallet signs one EIP-712 message with `eth_signTypedData_v4`. All types, field
order, case, and spaces are exact.

Domain type and values:

```text
EIP712Domain(string name,string version,bytes32 salt)
name: Starknet Address Registry
version: 1
```

`salt` is the registry's full Starknet address as a 32-byte big-endian word.

Two optional domain fields are absent on purpose. `verifyingContract` holds a
20-byte address, so a Starknet address does not fit. `chainId` must match the
wallet's active Ethereum network, and Starknet is never that network. The salt and
the signed network name bind the signature to one registry on one network instead,
so a wallet can sign on any Ethereum network.

Message type:

```text
LinkStarknetAccount(address ethereumAddress,bytes32 starknetAccount,string network,uint256 nonce,uint256 deadline)
```

| Field             | Value                                                                   |
| ----------------- | ----------------------------------------------------------------------- |
| `ethereumAddress` | The address being linked, which must be the signer                      |
| `starknetAccount` | The account that will submit the link, as a full 32-byte word           |
| `network`         | The network name for the registry's chain                               |
| `nonce`           | The address's current nonce in this registry                            |
| `deadline`        | The last block timestamp, in Unix seconds, at which the signature works |

The digest is `keccak256(0x1901 || domainSeparator || hashStruct(message))`.
Signatures require `1 <= r < n`, `1 <= s <= n/2`, valid secp256k1 recovery, and a
recovered address equal to `ethereumAddress` (`n` is the curve order).
`ethereumAddress` must not be `0x3f17f1962b36e491b30a40b2405849e597ba5fb5`, the last
20 bytes of `keccak256` of 64 zero bytes: Cairo core derives it for a signature that
recovers to the point at infinity, which anyone can make for any digest without a
key. `link` rejects that address as a bad signature.

## Operations

| Operation                                     | Requires                                                                                      | Effect                                                                                     |
| --------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `link(ethereum_address, deadline, signature)` | Block time at or before `deadline`; a valid signature naming the caller and the current nonce | Links the address to the caller, replacing any earlier link, and advances the nonce by one |
| `unlink(ethereum_address)`                    | The caller is the linked account                                                              | Removes the link; the nonce is unchanged                                                   |

The registry reads the caller, nonce, network, and its own address from the chain
rather than from calldata. A signature submitted by another account, submitted
twice, or made for another registry or network therefore fails as a bad signature.

Relinking needs only the wallet's signature and the new account's call. The earlier
account does not take part. A wallet cannot remove its own link: the linked account
unlinks it, or the wallet signs a link to another account. A signature that has not
been submitted stops working after its deadline or once another link uses its nonce.
Unlinking does not cancel it, because the nonce stays the same.

A failed call changes nothing and emits no events:

| Error              | Meaning                                                                                                                      |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `AR_BAD_CHAIN`     | Deployment on a chain other than `SN_MAIN` or `SN_SEPOLIA`                                                                   |
| `AR_EXPIRED`       | `link` after `deadline`                                                                                                      |
| `AR_BAD_SIGNATURE` | An invalid signature, or a valid one for another address, account, nonce (including a replay), deadline, registry or network |
| `AR_NOT_LINKED`    | `unlink` by any account other than the linked one                                                                            |

A signature for the last `u64` nonce fails with Cairo's own `u64_add Overflow`, because
the nonce can't advance.

`link` emits `Linked`. When it replaces a link it first emits `Unlinked` for the
earlier account, even if that is the same account. `unlink` emits `Unlinked`. Both
events have the Ethereum address and the Starknet address as keys, so an account's
addresses can be listed from events. The contract stores no list.

`is_associated(ethereum_address, starknet_address)` and `get_starknet_address` take
one storage read. The zero account is never associated.

## Client behavior

Before signing, show the full Ethereum and Starknet addresses, the network, and the
deadline. Say that links are public, that they persist until replaced or removed,
and, when the address is already linked, that signing moves it. Distinguish the
Ethereum signature from the account's Starknet transaction and its fee.

Authenticate the registry's class and chain, and read the nonce, at one block before
signing. The SDK proposes a deadline 900 seconds after that block's time. Recheck
and simulate before submission. Treat a dismissed wallet prompt as local
abandonment. Claim completion only after successful execution and state readback.
Verify how a wallet displays the message before advertising support for it.
