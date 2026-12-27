# Changelog

## 2.0.0

Supports the simplified registry only; use 1.0.0 for the earlier deployments.

- One signed message, `LinkStarknetAccount`, under a fixed EIP-712 name and version
  with the registry address as the salt. It names no Ethereum chain, so signing no
  longer depends on the wallet's network.
- Linking replaces an earlier link. `prepareMove`, `prepareRevoke`, and
  `invalidatePendingIncoming` are gone.
- `getEthereumNonce` is now `getNonce` and returns a u64. Recipient nonces, reverse
  listing, `compareLinkedAddresses`, `getSigningDomain`, and `getVersion` are gone.
- `TrustedDeployment` no longer has an Ethereum chain, label, or protocol revision.

## 1.0.0

Initial public package release.
Signed protocol version `1` and approved signing revision
`5beae0d4f74dfc4ed9cc664db98d28e5c4f5b96a` are independent of package versioning.

- Generic authenticated registry reads, link/move/revoke signing, unsigned unlink
  and incoming-request cancellation, and adapter-owned submission/readback.
- Exact tested archive retention is available through the local package gate.
- Source-bound checks include packed imports, strict declarations and 13 browser
  digest/recovery fixtures.
