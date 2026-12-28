import {
  accountAddress,
  ethereumAddress,
  feltHash,
  nonzero,
  rpcInteger,
  unsigned,
  word,
} from './addresses.js';
import { failure, providerFailure, requireInput } from './errors.js';
import type {
  AccountAddress,
  BlockSnapshot,
  Hash32,
  RegistryReader,
  TrustedDeployment,
} from './protocol.js';
import { deployment } from './typed-data.js';

/** Consumer-owned transport. Every class/call read MUST use the supplied concrete block. */
export interface RegistryTransport {
  getBlock(
    blockHash?: Hash32,
  ): Promise<{ readonly blockHash: Hash32; readonly timestamp: bigint }>;
  getChainId(): Promise<bigint>;
  getClassHash(
    registryAddress: AccountAddress,
    blockHash: Hash32,
  ): Promise<Hash32>;
  call(
    call: {
      readonly contractAddress: AccountAddress;
      readonly entrypoint: string;
      readonly calldata: readonly string[];
    },
    blockHash: Hash32,
  ): Promise<readonly string[]>;
}
export function createRegistryReader(
  input: TrustedDeployment,
  transport: RegistryTransport,
): RegistryReader {
  const trusted = Object.freeze(deployment(input));
  async function raw(
    entrypoint: string,
    calldata: readonly string[],
    block: Hash32,
  ): Promise<readonly string[]> {
    try {
      const result = await transport.call(
        { contractAddress: trusted.registryAddress, entrypoint, calldata },
        feltHash(block),
      );
      requireInput(Array.isArray(result), 'Malformed RPC result');
      return result.map((value) => rpcInteger(value).toString());
    } catch (cause) {
      throw providerFailure(cause, 'query');
    }
  }
  async function authenticateOnce(block: Hash32): Promise<void> {
    try {
      const [chain, klass] = await Promise.all([
        transport.getChainId(),
        transport.getClassHash(trusted.registryAddress, feltHash(block)),
      ]);
      if (
        chain !== trusted.accountChainId ||
        feltHash(klass) !== trusted.classHash
      )
        throw failure(
          'deployment-mismatch',
          'query',
          'Registry identity does not match trusted deployment',
        );
    } catch (cause) {
      throw providerFailure(cause, 'query');
    }
  }
  const authenticating = new Map<Hash32, Promise<void>>();
  function authenticate(blockInput: Hash32): Promise<void> {
    const block = feltHash(blockInput);
    const pending = authenticating.get(block);
    if (pending) return pending;
    const result = authenticateOnce(block).finally(() => {
      authenticating.delete(block);
    });
    authenticating.set(block, result);
    return result;
  }
  async function read(
    entrypoint: string,
    calldata: readonly string[],
    block: Hash32,
  ): Promise<readonly string[]> {
    await authenticate(block);
    return raw(entrypoint, calldata, block);
  }
  function single(values: readonly string[]): bigint {
    requireInput(values.length === 1, 'Unexpected RPC result arity');
    return rpcInteger(values[0]);
  }
  const reader: RegistryReader = {
    deployment: trusted,
    async getStarknetAddress(ethereum, block) {
      return accountAddress(
        word(
          single(
            await read(
              'get_starknet_address',
              [BigInt(ethereumAddress(ethereum)).toString()],
              block,
            ),
          ),
        ),
      );
    },
    async getNonce(ethereum, block) {
      return unsigned(
        single(
          await read(
            'get_nonce',
            [BigInt(ethereumAddress(ethereum)).toString()],
            block,
          ),
        ),
        64,
      );
    },
    async isAssociated(ethereum, account, block) {
      const value = single(
        await read(
          'is_associated',
          [
            BigInt(ethereumAddress(ethereum)).toString(),
            BigInt(accountAddress(account)).toString(),
          ],
          block,
        ),
      );
      requireInput(value === 0n || value === 1n, 'Malformed native bool');
      return value === 1n;
    },
    async snapshot(requested, ethereumInput, accountInput, blockInput) {
      const requestedDeployment = deployment(requested);
      requireInput(
        Object.entries(trusted).every(
          ([key, value]) =>
            requestedDeployment[key as keyof TrustedDeployment] === value,
        ),
        'Reader deployment mismatch',
      );
      const ethereum = ethereumAddress(ethereumInput),
        account = nonzero(accountAddress(accountInput));
      try {
        const header = await transport.getBlock(blockInput);
        const block = feltHash(header.blockHash);
        requireInput(
          blockInput === undefined || block === feltHash(blockInput),
          'Block header mismatch',
        );
        const [current, nonce] = await Promise.all([
          reader.getStarknetAddress(ethereum, block),
          reader.getNonce(ethereum, block),
        ]);
        const result: BlockSnapshot = {
          blockHash: block,
          timestamp: unsigned(header.timestamp, 64),
          classHash: trusted.classHash,
          ethereumAddress: ethereum,
          accountAddress: account,
          currentAccountAddress: current,
          nonce,
        };
        return result;
      } catch (cause) {
        throw providerFailure(cause, 'query');
      }
    },
  };
  return reader;
}
