import {
  accountAddress,
  ethereumAddress,
  feltHash,
  nonzero,
  unsigned,
  ZERO_ACCOUNT,
} from './addresses.js';
import { signWithProvider } from './adapters.js';
import {
  confirmationUnavailable,
  failure,
  isValue,
  providerFailure,
  requireInput,
} from './errors.js';
import type {
  AccountAdapter,
  RegistryClientError,
  AccountAddress,
  BlockSnapshot,
  EthereumAddress,
  Hash32,
  PreparedRequest,
  ReadbackObservation,
  RegistryCall,
  RegistryClient,
  RegistryReader,
  SignedRequest,
  SubmissionResult,
  TrustedDeployment,
} from './protocol.js';
import { checkedSignature, encodeSigned, recoverSigner } from './signature.js';
import {
  authenticatePrepared,
  checkedSnapshot,
  deployment,
  prepareRequest,
} from './typed-data.js';

export interface RegistryClientOptions {
  readonly deployment: TrustedDeployment;
  readonly reader: RegistryReader;
  readonly account: AccountAdapter;
}
interface ExpectedEffect {
  readonly ethereum: EthereumAddress;
  readonly current: AccountAddress;
  readonly nonce: bigint;
}
interface Attempt {
  readonly active: () => void;
  readonly cancelled: Promise<never>;
  finish(): void;
}
async function accountAttempt<T>(
  account: AccountAdapter,
  stage: RegistryClientError['stage'],
  action: (attempt: Attempt) => Promise<T>,
): Promise<T> {
  let invalidated: Error | undefined;
  const state = { finished: false };
  let cancel!: (error: Error) => void;
  const cancelled = new Promise<never>((_, reject) => {
    cancel = reject;
  });
  void cancelled.catch(() => undefined);
  let generation: bigint;
  let unsubscribe: (() => void) | undefined;
  let checkActive: (() => void) | undefined;
  let failed = false;
  try {
    generation = account.generation();
    requireInput(
      typeof generation === 'bigint' && generation >= 0n,
      'Malformed account generation',
    );
    function invalidate(reason: unknown): void {
      if (state.finished) return;
      const valid =
        reason === 'account-changed' ||
        reason === 'chain-changed' ||
        reason === 'disconnected';
      invalidated ??= failure(
        valid ? reason : 'invalid-input',
        stage,
        valid
          ? 'Native account changed during attempt'
          : 'Malformed account change reason',
      );
      cancel(invalidated);
    }
    function active(): void {
      if (account.generation() !== generation) invalidate('account-changed');
      if (invalidated) throw invalidated;
    }
    checkActive = active;
    const stop = account.subscribeChange(invalidate);
    unsubscribe = stop;
    function finish(): void {
      unsubscribe = undefined;
      stop();
      active();
      state.finished = true;
    }
    active();
    const result = await Promise.race([
      cancelled,
      action({ active, cancelled, finish }),
    ]);
    if (!state.finished) active();
    return result;
  } catch (cause) {
    failed = true;
    throw providerFailure(cause, stage);
  } finally {
    if (!state.finished) {
      try {
        unsubscribe?.();
        if (!failed) checkActive?.();
      } catch (cause) {
        if (!failed) throw providerFailure(cause, stage);
      } finally {
        state.finished = true;
      }
    }
  }
}
export function createRegistryClient(
  options: RegistryClientOptions,
): RegistryClient {
  const trusted = Object.freeze(deployment(options.deployment)),
    reader = options.reader,
    account = options.account;
  async function identity(attempt: Attempt): Promise<AccountAddress> {
    try {
      attempt.active();
      const current = await account.identity();
      attempt.active();
      if (current.chainId !== trusted.accountChainId)
        throw failure(
          'chain-changed',
          'validate',
          'Account chain differs from deployment',
        );
      return nonzero(accountAddress(current.address));
    } catch (cause) {
      throw providerFailure(cause, 'validate');
    }
  }
  async function snapshot(
    ethereum: EthereumAddress,
    destination: AccountAddress,
    attempt: Attempt,
    blockHash?: Hash32,
  ): Promise<BlockSnapshot> {
    try {
      attempt.active();
      const result = checkedSnapshot(
        trusted,
        await reader.snapshot(trusted, ethereum, destination, blockHash),
      );
      attempt.active();
      requireInput(
        blockHash === undefined || result.blockHash === blockHash,
        'Snapshot block mismatch',
      );
      requireInput(
        result.ethereumAddress === ethereum &&
          result.accountAddress === destination,
        'Snapshot request identity mismatch',
      );
      return result;
    } catch (cause) {
      throw providerFailure(cause, 'prepare');
    }
  }
  async function prepare(
    ethereumInput: EthereumAddress,
    deadline: bigint | undefined,
    attempt: Attempt,
  ): Promise<PreparedRequest> {
    const destination = await identity(attempt),
      ethereum = nonzero(ethereumAddress(ethereumInput));
    const current = await snapshot(ethereum, destination, attempt);
    if ((await identity(attempt)) !== destination)
      throw failure(
        'account-changed',
        'prepare',
        'Account changed while preparing',
      );
    return prepareRequest(trusted, current, deadline);
  }
  function configured(prepared: PreparedRequest): PreparedRequest {
    const valid = authenticatePrepared(prepared),
      d = valid.deployment;
    requireInput(
      Object.entries(trusted).every(
        ([key, value]) => d[key as keyof TrustedDeployment] === value,
      ),
      'Prepared deployment differs from client configuration',
    );
    return valid;
  }
  async function currentRequest(
    prepared: PreparedRequest,
    attempt: Attempt,
    assertActive: () => void = attempt.active,
    blockHash?: Hash32,
  ): Promise<BlockSnapshot> {
    const p = configured(prepared),
      destination = await identity(attempt);
    assertActive();
    if (destination !== p.request.accountAddress)
      throw failure(
        'account-changed',
        'validate',
        'Connected account is not the signed destination',
      );
    const state = await snapshot(
      p.request.ethereumAddress,
      destination,
      attempt,
      blockHash,
    );
    assertActive();
    if (state.timestamp > p.request.deadline)
      throw failure('expired', 'validate', 'Request deadline has passed');
    if (state.nonce !== p.request.nonce)
      throw failure(
        'stale-request',
        'validate',
        'Nonce already used; prepare a new request',
      );
    if (state.currentAccountAddress !== p.snapshot.currentAccountAddress)
      throw failure(
        'stale-request',
        'validate',
        'Linked account changed since it was shown; prepare a new request',
      );
    if ((await identity(attempt)) !== destination)
      throw failure(
        'account-changed',
        'validate',
        'Account changed during validation',
      );
    assertActive();
    return state;
  }
  async function validate(
    signed: SignedRequest,
    attempt: Attempt,
    blockHash?: Hash32,
  ): Promise<BlockSnapshot> {
    const p = configured(signed.prepared);
    requireInput(
      ethereumAddress(signed.recoveredAddress) === p.request.ethereumAddress,
      'Stored recovered signer differs',
    );
    await recoverSigner(p.digest, signed.signature, p.request.ethereumAddress);
    attempt.active();
    return currentRequest(p, attempt, attempt.active, blockHash);
  }
  async function readback(
    receipt: SubmissionResult['receipt'],
    expected: readonly ExpectedEffect[],
  ): Promise<SubmissionResult> {
    try {
      const observations: ReadbackObservation[] = [];
      let matched = true;
      for (const [index, effect] of expected.entries()) {
        const [mapping, nonce] = await Promise.all([
          reader.getStarknetAddress(effect.ethereum, receipt.blockHash),
          reader.getNonce(effect.ethereum, receipt.blockHash),
        ]);
        const observed = {
          requestIndex: index,
          ethereumAddress: effect.ethereum,
          accountAddress: accountAddress(mapping),
          nonce: unsigned(nonce, 64),
        };
        observations.push(observed);
        if (
          observed.accountAddress !== effect.current ||
          observed.nonce !== effect.nonce
        )
          matched = false;
      }
      return {
        receipt,
        readback: {
          status: matched ? 'matched' : 'mismatch',
          blockHash: receipt.blockHash,
          observations,
        },
      };
    } catch (cause) {
      return {
        receipt,
        readback: {
          status: 'unavailable',
          blockHash: receipt.blockHash,
          cause,
        },
      };
    }
  }
  async function execute(
    calls: readonly RegistryCall[],
    expected: readonly ExpectedEffect[],
    destination: AccountAddress,
    attempt: Attempt,
  ): Promise<SubmissionResult> {
    attempt.active();
    try {
      await account.simulate(calls);
    } catch (cause) {
      throw failure(
        'simulation-failed',
        'simulate',
        'Account simulation failed',
        cause,
      );
    }
    attempt.active();
    if ((await identity(attempt)) !== destination)
      throw failure(
        'account-changed',
        'execute',
        'Account changed before execution',
      );
    attempt.finish();
    let hash: Hash32;
    try {
      hash = feltHash(await account.execute(calls));
    } catch (cause) {
      throw providerFailure(cause, 'execute');
    }
    let receipt;
    try {
      receipt = await account.wait(hash);
      requireInput(
        feltHash(receipt.transactionHash) === hash &&
          (isValue(receipt.status, 'succeeded') ||
            isValue(receipt.status, 'reverted')),
        'Malformed or mismatched receipt',
      );
      receipt = {
        transactionHash: hash,
        status: receipt.status,
        blockHash: feltHash(receipt.blockHash),
      };
    } catch (cause) {
      throw confirmationUnavailable(hash, cause);
    }
    if (receipt.status === 'reverted')
      throw failure(
        'execution-reverted',
        'wait',
        'Transaction execution reverted',
        receipt,
      );
    return readback({ ...receipt, status: 'succeeded' }, expected);
  }
  function unlinkCall(ethereum: EthereumAddress): RegistryCall {
    return {
      contractAddress: trusted.registryAddress,
      entrypoint: 'unlink',
      calldata: [BigInt(nonzero(ethereumAddress(ethereum))).toString()],
    };
  }
  async function unlink(
    ethereumInput: EthereumAddress,
    attempt: Attempt,
  ): Promise<SubmissionResult> {
    const ethereum = nonzero(ethereumAddress(ethereumInput)),
      destination = await identity(attempt),
      state = await snapshot(ethereum, destination, attempt);
    if (state.currentAccountAddress !== destination)
      throw failure(
        'stale-request',
        'validate',
        'Only the current linked account can unlink',
      );
    if ((await identity(attempt)) !== destination)
      throw failure(
        'account-changed',
        'execute',
        'Account changed before simulation',
      );
    return execute(
      [unlinkCall(ethereum)],
      [{ ethereum, current: ZERO_ACCOUNT, nonce: state.nonce }],
      destination,
      attempt,
    );
  }
  return {
    prepareLink: (ethereum, deadline) =>
      accountAttempt(account, 'prepare', (attempt) =>
        prepare(ethereum, deadline, attempt),
      ),
    async sign(input, provider) {
      return accountAttempt(account, 'sign', async (attempt) => {
        const prepared = configured(input);
        let destination: AccountAddress;
        return signWithProvider(prepared, provider, {
          cancelled: attempt.cancelled,
          assertActive: attempt.active,
          async before(assertActive) {
            destination = await identity(attempt);
            assertActive();
            await currentRequest(prepared, attempt, assertActive);
          },
          async after(assertActive) {
            if ((await identity(attempt)) !== destination)
              throw failure(
                'account-changed',
                'sign',
                'Account changed during Ethereum signing',
              );
            assertActive();
          },
        });
      });
    },
    async validate(signed) {
      await accountAttempt(account, 'validate', (attempt) =>
        validate(signed, attempt),
      );
    },
    encode(signed) {
      configured(signed.prepared);
      return encodeSigned(signed);
    },
    buildUnlinkCall: unlinkCall,
    async submit(input) {
      return accountAttempt(account, 'validate', async (attempt) => {
        const signed = input.map((value) => ({
          prepared: configured(value.prepared),
          signature: checkedSignature(value.signature),
          recoveredAddress: ethereumAddress(value.recoveredAddress),
        }));
        requireInput(
          signed.length > 0 &&
            new Set(
              signed.map((request) =>
                ethereumAddress(request.prepared.request.ethereumAddress),
              ),
            ).size === signed.length,
          'Batch requires independent Ethereum requests',
        );
        const destination = await identity(attempt),
          effects: ExpectedEffect[] = [],
          calls: RegistryCall[] = [];
        let blockHash: Hash32 | undefined;
        for (const request of signed) {
          const state = await validate(request, attempt, blockHash);
          blockHash = state.blockHash;
          effects.push({
            ethereum: state.ethereumAddress,
            current: destination,
            nonce: state.nonce + 1n,
          });
          calls.push(encodeSigned(request));
        }
        if ((await identity(attempt)) !== destination)
          throw failure(
            'account-changed',
            'execute',
            'Account changed before simulation',
          );
        return execute(calls, effects, destination, attempt);
      });
    },
    unlink: (ethereum) =>
      accountAttempt(account, 'validate', (attempt) =>
        unlink(ethereum, attempt),
      ),
  };
}
