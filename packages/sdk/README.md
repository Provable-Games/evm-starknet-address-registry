# Address registry SDK

Framework-independent ESM SDK for linking Ethereum addresses to Starknet accounts. It
authenticates registry reads, prepares a link, signs it with a selected Ethereum
provider, and can simulate, submit, and read back Starknet transactions through
application adapters.

Version 2 supports only the registry version in this repository. Use 1.0.0 for the
[recorded deployments](https://github.com/Provable-Games/evm-starknet-address-registry/blob/main/deployments/README.md).

## Install

Version 2.0.0 is not on npm yet, so an unversioned install gives 1.0.0, which this
guide does not cover. Once it is published:

```sh
npm install @provable-games/evm-starknet-address-registry@2.0.0
```

Until then, run `npm ci`, `npm run build`, and
`npm pack --workspace @provable-games/evm-starknet-address-registry` in this
repository, and install the resulting archive.

The application supplies a reviewed `TrustedDeployment`, a `RegistryTransport`, an
`AccountAdapter`, and the selected EIP-1193 provider. The SDK does not discover
wallets, choose a registry, manage session policy, or set application eligibility.
See the [client example](https://github.com/Provable-Games/evm-starknet-address-registry/blob/main/examples/client/README.md) and
[public types](https://github.com/Provable-Games/evm-starknet-address-registry/blob/main/packages/sdk/src/protocol.ts).

## Basic flow

```ts
import {
  createRegistryClient,
  createRegistryReader,
} from '@provable-games/evm-starknet-address-registry';

// The host application supplies and reviews these values and adapters.
const reader = createRegistryReader(trustedDeployment, registryTransport);
const client = createRegistryClient({
  deployment: trustedDeployment,
  reader,
  account: accountAdapter,
});
const prepared = await client.prepareLink(ethereumAddress);
// Show both full addresses, the network, the deadline, any account being replaced
// (prepared.snapshot.currentAccountAddress), and the public, persistent effect
// before opening the wallet prompt. Say that a separate Starknet transaction, with
// its own fee, follows the signature.
const signed = await client.sign(prepared, selectedEthereumProvider);
const result = await client.submit([signed]);
```

Linking an address that is already linked replaces the earlier account. `encode`
returns a call for an application-owned multicall, and `buildUnlinkCall` creates an
unlink call for the linked account. `unlink` simulates and submits it. A wallet cannot
unlink itself.

## Trust and reads

`TrustedDeployment` binds the Starknet chain, the full registry address, expected class
hash, and ABI SHA-256. Each reader query checks the actual chain and class at a
concrete block; together with the registry address they fix the signed domain. The
application remains responsible for choosing a trustworthy RPC and deployment.

Internal Ethereum addresses are lowercase 20-byte hex; account addresses and
hashes use full 32-byte words with context-specific range checks. Numeric values
are `bigint`. The exported address aliases are structural TypeScript types, so
untrusted values still require runtime validation. The
[protocol specification](https://github.com/Provable-Games/evm-starknet-address-registry/blob/main/protocol/spec.md) defines the exact signed
message and calldata.

## Signing and submission

The SDK requests `eth_signTypedData_v4` from the injected provider. The message names
no Ethereum chain, so the wallet can sign on any network. The SDK accepts
65-byte v0/1/27/28 and ERC-2098 signatures, checks low-s and recovered signer,
and offers no personal-sign fallback. Prepared requests use the current authenticated
nonce and default to a deadline 900 seconds after the observed block time.

A mutable `AccountAdapter` must synchronously increment `generation()` and notify
`subscribeChange` listeners on every account, chain, or disconnect transition.
Changes cancel pending work before execution. Once `execute` returns a transaction
hash, the SDK continues tracking that transaction even if the account changes.

`submit` reauthenticates state and identity, simulates, executes, waits for a
receipt, and reads state at the receipt block. A successful receipt is retained
even when readback is `mismatch` or `unavailable`; either outcome needs inspection
before presenting a currently active association. If a submitted hash is known
but confirmation is inconclusive, the error is `confirmation-unavailable` with
that hash. Reconcile it before attempting another transaction.

## Local checks

After the [repository setup](https://github.com/Provable-Games/evm-starknet-address-registry#setup), run from the root:

```sh
npm run format:check
npm run build
npm run lint
npm run typecheck
npm run test:coverage
npm run check:package
```

Unit tests use mocked adapters. The [local integration suite](https://github.com/Provable-Games/evm-starknet-address-registry/blob/main/scripts/integration/README.md)
executes the built SDK with the contract and disposable software keys.
