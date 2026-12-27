/** Frozen public protocol agreement. Runtime factories implement these interfaces. */
export type Hex = `0x${string}`;
/** Canonical lowercase 0x + exactly 40 hex digits internally; ERC-55 only for display.
 * These structural aliases are mutually assignable and provide no nominal width safety.
 * Runtime code must validate all untrusted inputs before normalization.
 */
export type EthereumAddress = Hex;
/** Canonical lowercase 0x + exactly 64 hex digits; validate the native range for each context. */
export type AccountAddress = Hex;
/** Canonical lowercase 32-byte word; validate native felt bounds when used for chain hashes. */
export type Hash32 = Hex;

export interface Signature {
  readonly r: bigint;
  readonly s: bigint;
  readonly yParity: boolean;
}
export interface LinkRequest {
  readonly ethereumAddress: EthereumAddress;
  readonly accountAddress: AccountAddress;
  readonly nonce: bigint;
  readonly deadline: bigint;
}
export interface TrustedDeployment {
  readonly accountChainId: bigint;
  readonly registryAddress: AccountAddress;
  readonly classHash: Hash32;
  readonly abiSha256: string;
}
export interface BlockSnapshot {
  readonly blockHash: Hash32;
  readonly timestamp: bigint;
  readonly classHash: Hash32;
  readonly ethereumAddress: EthereumAddress;
  readonly accountAddress: AccountAddress;
  /** The account a new link would replace, zero when unlinked. */
  readonly currentAccountAddress: AccountAddress;
  readonly nonce: bigint;
}
export interface TypedField<
  Name extends string = string,
  Type extends string = string,
> {
  readonly name: Name;
  readonly type: Type;
}
/** JSON-safe exact signed message; integers are canonical decimal strings.
 * Runtime code must also reject unknown keys and validate values.
 */
export interface TypedData {
  readonly types: {
    readonly EIP712Domain: readonly [
      TypedField<'name', 'string'>,
      TypedField<'version', 'string'>,
      TypedField<'salt', 'bytes32'>,
    ];
    readonly LinkStarknetAccount: readonly [
      TypedField<'ethereumAddress', 'address'>,
      TypedField<'starknetAccount', 'bytes32'>,
      TypedField<'network', 'string'>,
      TypedField<'nonce', 'uint256'>,
      TypedField<'deadline', 'uint256'>,
    ];
  };
  readonly primaryType: 'LinkStarknetAccount';
  readonly domain: {
    readonly name: 'Starknet Address Registry';
    readonly version: '1';
    /** The registry's own Starknet address. */
    readonly salt: Hash32;
  };
  readonly message: {
    readonly ethereumAddress: EthereumAddress;
    readonly starknetAccount: AccountAddress;
    readonly network: NetworkName;
    readonly nonce: string;
    readonly deadline: string;
  };
}
export type NetworkName = 'Starknet mainnet' | 'Starknet Sepolia';
export interface PreparedRequest {
  readonly deployment: TrustedDeployment;
  readonly snapshot: BlockSnapshot;
  readonly request: LinkRequest;
  readonly typedData: TypedData;
  readonly digest: Hash32;
}
export interface SignedRequest {
  readonly prepared: PreparedRequest;
  readonly signature: Signature;
  readonly recoveredAddress: EthereumAddress;
}
export interface RegistryCall {
  readonly contractAddress: AccountAddress;
  readonly entrypoint: 'link' | 'unlink';
  readonly calldata: readonly string[];
}
export interface TransactionReceipt {
  readonly transactionHash: Hash32;
  readonly status: 'succeeded' | 'reverted';
  readonly blockHash: Hash32;
}
/** A confirmed success remains confirmed when a later read fails or observes newer state. */
export interface SuccessfulTransactionReceipt extends TransactionReceipt {
  readonly status: 'succeeded';
}
export interface ReadbackObservation {
  readonly requestIndex: number;
  readonly ethereumAddress: EthereumAddress;
  /** Observed current forward mapping, zero when unlinked; not the requested destination. */
  readonly accountAddress: AccountAddress;
  readonly nonce: bigint;
}
export type ReadbackResult =
  | {
      readonly status: 'matched' | 'mismatch';
      readonly blockHash: Hash32;
      readonly observations: readonly ReadbackObservation[];
    }
  | {
      readonly status: 'unavailable';
      readonly blockHash: Hash32;
      readonly cause: unknown;
    };
export interface SubmissionResult {
  readonly receipt: SuccessfulTransactionReceipt;
  /** readback.blockHash must equal receipt.blockHash, including unavailable reads. */
  readonly readback: ReadbackResult;
}
/** Adapters preserve provider errors and never silently choose a signing fallback. */
export interface EthereumProvider {
  request(args: {
    readonly method: string;
    readonly params?: readonly unknown[];
  }): Promise<unknown>;
  on(
    event: 'accountsChanged' | 'disconnect',
    listener: (value: unknown) => void,
  ): void;
  removeListener(
    event: 'accountsChanged' | 'disconnect',
    listener: (value: unknown) => void,
  ): void;
}
/** Reads must authenticate all fields at one concrete block, including the class hash. */
export interface RegistryReader {
  readonly deployment: TrustedDeployment;
  getNonce(
    ethereumAddress: EthereumAddress,
    blockHash: Hash32,
  ): Promise<bigint>;
  snapshot(
    deployment: TrustedDeployment,
    ethereumAddress: EthereumAddress,
    accountAddress: AccountAddress,
    blockHash?: Hash32,
  ): Promise<BlockSnapshot>;
  getStarknetAddress(
    ethereumAddress: EthereumAddress,
    blockHash: Hash32,
  ): Promise<AccountAddress>;
  isAssociated(
    ethereumAddress: EthereumAddress,
    accountAddress: AccountAddress,
    blockHash: Hash32,
  ): Promise<boolean>;
}
export type AccountChangeReason =
  'account-changed' | 'chain-changed' | 'disconnected';
export interface AccountAdapter {
  /** Synchronous, nonnegative generation; increases on every identity/network/disconnect transition. */
  generation(): bigint;
  /** Synchronous registration/removal; emit every transition, including A -> B -> A. */
  subscribeChange(listener: (reason: AccountChangeReason) => void): () => void;
  identity(): Promise<{
    readonly address: AccountAddress;
    readonly chainId: bigint;
  }>;
  simulate(calls: readonly RegistryCall[]): Promise<void>;
  execute(calls: readonly RegistryCall[]): Promise<Hash32>;
  wait(transactionHash: Hash32): Promise<TransactionReceipt>;
}
/** Generic client interface implemented by createRegistryClient. */
export interface RegistryClient {
  prepareLink(
    ethereumAddress: EthereumAddress,
    deadline?: bigint,
  ): Promise<PreparedRequest>;
  sign(
    prepared: PreparedRequest,
    provider: EthereumProvider,
  ): Promise<SignedRequest>;
  validate(signed: SignedRequest): Promise<void>;
  encode(signed: SignedRequest): RegistryCall;
  buildUnlinkCall(ethereumAddress: EthereumAddress): RegistryCall;
  submit(signed: readonly SignedRequest[]): Promise<SubmissionResult>;
  unlink(ethereumAddress: EthereumAddress): Promise<SubmissionResult>;
}

/** Contract codes apply only after successful native ABI decoding. */
export type RegistryRevertCode =
  'AR_BAD_CHAIN' | 'AR_EXPIRED' | 'AR_BAD_SIGNATURE' | 'AR_NOT_LINKED';
/** A known submitted hash must survive any inconclusive wait; never automatically resubmit. */
export type RegistryClientError = Error &
  (
    | {
        readonly kind: 'confirmation-unavailable';
        readonly stage: 'wait';
        readonly transactionHash: Hash32;
        readonly message: string;
        readonly cause: unknown;
      }
    | {
        readonly kind:
          | 'invalid-input'
          | 'deployment-mismatch'
          | 'account-changed'
          | 'chain-changed'
          | 'disconnected'
          | 'stale-request'
          | 'expired'
          | 'invalid-signature'
          | 'user-rejected'
          | 'unsupported-method'
          | 'registry-revert'
          | 'simulation-failed'
          | 'execution-reverted'
          | 'provider';
        readonly stage:
          | 'prepare'
          | 'sign'
          | 'validate'
          | 'simulate'
          | 'execute'
          | 'wait'
          | 'readback'
          | 'query';
        readonly message: string;
        readonly registryCode?: RegistryRevertCode;
        readonly cause?: unknown;
      }
  );
