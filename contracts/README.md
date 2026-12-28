# Ethereum address association registry

`EthereumAddressAssociationRegistry` is an immutable Starknet contract that maps each
Ethereum address to at most one Starknet account. An account can be linked from many
addresses. The contract has no owner, upgrade path, asset policy, or external account
verifier.

The recorded [Mainnet and Sepolia deployments](https://github.com/Provable-Games/evm-starknet-address-registry/blob/main/deployments/README.md) are the previous registry version.
They have a different interface, signed message, and class, and this source does not
rebuild them. No deployment of this version is recorded yet.

## Interface

| Function                                      | Authorization                                                       | Effect                                              |
| --------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------- |
| `link(ethereum_address, deadline, signature)` | Ethereum EIP-712 signature naming the calling account and its nonce | Link the address to the caller, replacing any link  |
| `unlink(ethereum_address)`                    | Current linked account caller                                       | Remove the link                                     |
| `is_associated(ethereum_address, account)`    | None                                                                | Whether this exact link exists, in one storage read |
| `get_starknet_address(ethereum_address)`      | None                                                                | The linked account, or zero                         |
| `get_nonce(ethereum_address)`                 | None                                                                | The nonce for the next signature                    |

The constructor takes no arguments and accepts only `SN_MAIN` and `SN_SEPOLIA`.
Failed calls leave storage unchanged and emit no events. A wallet cannot remove its
own link; it can replace it by signing for another account. Consumers should
authenticate the deployed address and class hash before relying on a link.

The [protocol specification](https://github.com/Provable-Games/evm-starknet-address-registry/blob/main/protocol/spec.md)
defines the signed message, state transitions, and errors. The
[compiler ABI and vectors](https://github.com/Provable-Games/evm-starknet-address-registry/blob/main/protocol/README.md)
fix them for both the contract and SDK.

## Local checks

From the repository root, after [setup](https://github.com/Provable-Games/evm-starknet-address-registry/blob/main/README.md#setup):

```sh
scarb --manifest-path contracts/Scarb.toml fmt --check
scarb --manifest-path contracts/Scarb.toml lint --test --deny-warnings
scarb --manifest-path contracts/Scarb.toml build
python3 scripts/check_protocol.py
python3 contracts/generate_golden_tests.py --check
python3 contracts/generate_execution_tests.py --check
python3 contracts/test_validation.py
python3 scripts/run_cairo_tests.py
```

The test wrapper rejects an empty Foundry suite. Tests cover the frozen vectors,
authorization and rejection paths, nonce transitions, the exact storage work of each
operation, and state-model sequences. The [production inventory](https://github.com/Provable-Games/evm-starknet-address-registry/blob/main/contracts/production-inventory.json)
and [resource cases](https://github.com/Provable-Games/evm-starknet-address-registry/blob/main/contracts/resource-cases.json)
record the coverage and measurement scope. To collect fresh evidence, use new
output directories:

```sh
python3 scripts/setup.py --components scarb foundry cairo-coverage
python3 contracts/run_evidence.py resources --output .tools/cairo-evidence/resources
python3 contracts/run_evidence.py coverage --output .tools/cairo-evidence/coverage
```
