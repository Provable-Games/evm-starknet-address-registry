# Protocol agreement

[spec.md](spec.md) is the normative source for the signed message, authorization, and
state transitions. The files here fix the contract/SDK agreement:

| Artifact                                           | Purpose                                                  |
| -------------------------------------------------- | -------------------------------------------------------- |
| [abi.json](abi.json)                               | Complete Cairo 2.20.0 / Scarb 2.20.1 compiler ABI        |
| [abi.provenance.json](abi.provenance.json)         | ABI SHA-256 and source provenance                        |
| [vectors.json](vectors.json)                       | Independent signing, calldata, event, and state examples |
| [vectors.provenance.json](vectors.provenance.json) | Reference generator and dependency identity              |
| [coverage-policy.json](coverage-policy.json)       | Contract and SDK coverage/resource policy                |

The ABI SHA-256 identifies the JSON artifact. It is distinct from a Starknet
class hash and an Ethereum Keccak digest. Generated Sierra and executable
artifacts are not committed. The [recorded deployments](../deployments/README.md) are
the previous registry version, which has a different ABI and signed message.

## Wire format

The production class is `contracts::registry::EthereumAddressAssociationRegistry`; its
interface is `contracts::interface::IAddressRegistry`. The constructor takes no
arguments. `link` calldata is seven felts: Ethereum address, deadline, `r` low and high,
`s` low and high, and `y_parity`, using Cairo's own `Signature` type. `y_parity` is 0 or 1;
Cairo reads any other nonzero felt as 1, which changes nothing else because a signature
works only once. `u256` calldata uses the low 128-bit limb first. Nonces and deadlines are `u64`.

`Linked` and `Unlinked` each have three keys, the event selector, the Ethereum address,
and the Starknet account, and no data. Replacing a link emits `Unlinked` for the earlier
account, then `Linked`.

## Independent verification

The vectors contain a first link, a replacement at the largest usable nonce and
deadline, and an unlink for each supported chain.
The isolated Python oracle does not import the contract or SDK hashing code. Its
addresses and public scalar 1 are test fixtures, not funded wallets.

From the repository root, after [setup](../README.md#setup):

```sh
python3 scripts/setup.py --components scarb foundry python
python3 scripts/setup_reference.py
python3 scripts/check_protocol.py
.tools/reference-venv/bin/python -I scripts/reference/generate.py
.tools/reference-venv/bin/python -I scripts/reference/test_oracle.py
```

`check_protocol.py` rebuilds the frozen ABI, checks source provenance, and checks
the vector-derived selector test. The reference commands check vector
reproducibility. The [contract guide](../contracts/README.md) and
[SDK guide](../packages/sdk/README.md) give the runtime checks. Consumers should
supply a trusted deployment and authenticate its class and chain at a concrete block
before requesting a signature.
