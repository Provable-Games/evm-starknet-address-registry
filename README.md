# EVM–Starknet Address Registry

An immutable Starknet registry and TypeScript SDK for linking Ethereum addresses to
Starknet accounts. Each Ethereum address has at most one linked account; an account
can be linked from many Ethereum addresses.

A link needs an EIP-712 signature from the Ethereum wallet and a call from the
Starknet account it names. A nonce and deadline prevent replay. Signing again for
another account replaces the link, and the linked account can remove it. Checking a
link takes one storage read. Asset and application policy remain with consumers.

The recorded [Mainnet and Sepolia deployments](deployments/README.md) are the previous registry version.
They have a different interface, signed message, and class, and this source does not
rebuild them. No deployment of this version is recorded yet.

## Repository guide

- [Contract](contracts/README.md): entrypoints, class identity, and local checks.
- [SDK](packages/sdk/README.md): authenticated reads, signing, and submission adapters.
- [Protocol artifacts](protocol/README.md): frozen ABI, independent vectors, and validation.
- [Local integration](scripts/integration/README.md): SDK and contract execution on Devnet.
- [Client](examples/client/README.md) and [consumer contract](examples/consumer/README.md): integration examples.

## Setup

On Linux x64 or ARM64 with glibc, install Git and Python 3.12 or newer. From the
repository root:

```sh
python3 scripts/setup.py
export PATH="$PWD/.tools/bin:$PATH"
unset UNIVERSAL_SIERRA_COMPILER
python3 scripts/check_bootstrap.py
npm ci
```

`toolchain.json` pins tool versions and download hashes. Setup installs tools under
`.tools`.

## Checks

```sh
scarb --manifest-path contracts/Scarb.toml fmt --check
scarb --manifest-path contracts/Scarb.toml lint --test --deny-warnings
scarb --manifest-path contracts/Scarb.toml build
python3 scripts/run_cairo_tests.py
npm run format:check
npm run build
npm run lint
npm run typecheck
npm run test:coverage
npm run check:package
```
