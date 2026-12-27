# Association preview example

`loadAssociationPreview` shows how a client can read whether an Ethereum address is
linked to the player's account. It renders loading, error, unlinked, linked, or linked
to another account. The last state carries that account so the client can say what a new
link would replace.

The host supplies an authenticated `RegistryReader`, account, Ethereum address, and
concrete block. Discard render callbacks from superseded loads. For signing, the host
also supplies the selected EIP-1193 provider and `AccountAdapter`; a mutable adapter
must increment `generation` and emit `subscribeChange` for every account, chain, or
disconnect transition.

Signing uses the selected wallet's `eth_signTypedData_v4` path. Submit calls through
the application's approved account execution flow. The preview is informational;
the [consumer contract](../consumer/README.md) demonstrates checking association
during execution.
