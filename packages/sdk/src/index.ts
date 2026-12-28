/** Runtime availability does not imply deployment or tested wallet compatibility. */
export const SDK_STATUS = 'implemented' as const;
export type {
  ReadbackObservation,
  ReadbackResult,
  SubmissionResult,
  SuccessfulTransactionReceipt,
  AccountAdapter,
  AccountChangeReason,
  AccountAddress,
  BlockSnapshot,
  EthereumAddress,
  EthereumProvider,
  Hash32,
  Hex,
  LinkRequest,
  NetworkName,
  PreparedRequest,
  RegistryCall,
  RegistryClient,
  RegistryClientError,
  RegistryRevertCode,
  RegistryReader,
  Signature,
  SignedRequest,
  TransactionReceipt,
  TrustedDeployment,
  TypedData,
  TypedField,
} from './protocol.js';

export { createRegistryClient } from './client.js';
export type { RegistryClientOptions } from './client.js';
export { createRegistryReader } from './queries.js';
export type { RegistryTransport } from './queries.js';
export {
  ethereumAddress,
  accountAddress,
  feltHash,
  hash32,
  word,
  ZERO_ACCOUNT,
} from './addresses.js';
export { parseSignature, recoverSigner, signatureHex } from './signature.js';
export {
  networkName,
  typedDigest,
  walletTypedData,
  ABI_SHA256,
} from './typed-data.js';
