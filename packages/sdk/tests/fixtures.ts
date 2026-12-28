/** Independent frozen synthetic oracle fixtures. All adapters in these tests are mocks. */
import { readFileSync } from 'node:fs';
import { vi } from 'vitest';
import type {
  AccountAdapter,
  BlockSnapshot,
  RegistryReader,
  SignedRequest,
  TrustedDeployment,
  TypedData,
} from '../src/protocol.js';
import { accountAddress, ethereumAddress, word } from '../src/addresses.js';
import { ABI_SHA256, prepareRequest } from '../src/typed-data.js';
import { parseSignature } from '../src/signature.js';
export interface Fixture {
  id: string;
  account_chain: 'SN_MAIN' | 'SN_SEPOLIA';
  typed_data: TypedData;
  hashes: {
    domain_separator: `0x${string}`;
    digest: `0x${string}`;
    struct_hash: `0x${string}`;
  };
  signature: {
    v_0_1: string;
    v_27_28: string;
    erc2098: string;
    r: string;
    s: string;
    y_parity: number;
  };
  entrypoint: string;
  calldata: string[];
  expected: {
    account_before: string;
    account_after: string;
    nonce_before: string;
    nonce_after: string;
  };
}
interface UnsignedFixture {
  id: string;
  entrypoint: 'unlink';
  calldata: [string];
}
const vectorArtifact = JSON.parse(
  readFileSync(
    new URL('../../../protocol/vectors.json', import.meta.url),
    'utf8',
  ),
) as {
  vectors: Fixture[];
  unsigned_vectors: UnsignedFixture[];
};
export const fixtures = vectorArtifact.vectors;
export const unsignedFixtures = vectorArtifact.unsigned_vectors;
export function fixtureState(fixture: Fixture) {
  const data = fixture.typed_data;
  const deployment: TrustedDeployment = {
    accountChainId:
      fixture.account_chain === 'SN_MAIN'
        ? 0x534e5f4d41494en
        : 0x534e5f5345504f4c4941n,
    registryAddress: data.domain.salt,
    classHash: word(123n),
    abiSha256: ABI_SHA256,
  };
  const snapshot: BlockSnapshot = {
    blockHash: word(44n),
    timestamp: 1000n,
    classHash: deployment.classHash,
    ethereumAddress: ethereumAddress(data.message.ethereumAddress),
    accountAddress: data.message.starknetAccount,
    currentAccountAddress: word(BigInt(fixture.expected.account_before)),
    nonce: BigInt(data.message.nonce),
  };
  const prepared = prepareRequest(
    deployment,
    snapshot,
    BigInt(data.message.deadline),
  );
  const signed: SignedRequest = {
    prepared,
    signature: parseSignature(fixture.signature.v_0_1),
    recoveredAddress: snapshot.ethereumAddress,
  };
  return { deployment, snapshot, prepared, signed };
}
export function firstFixture(): Fixture {
  const result = fixtures[0];
  if (!result) throw new Error('Missing frozen fixture');
  return result;
}
export function mocks(fixture = firstFixture()) {
  const state = fixtureState(fixture);
  const reader = {
    deployment: state.deployment,
    snapshot: vi.fn<RegistryReader['snapshot']>(
      async (_d, ethereum, account) => {
        await Promise.resolve();
        return {
          ...state.snapshot,
          ethereumAddress: ethereumAddress(ethereum),
          accountAddress: accountAddress(account),
        };
      },
    ),
    getStarknetAddress: vi.fn<RegistryReader['getStarknetAddress']>(
      async () => {
        await Promise.resolve();
        return state.snapshot.currentAccountAddress;
      },
    ),
    getNonce: vi.fn<RegistryReader['getNonce']>(async () => {
      await Promise.resolve();
      return state.snapshot.nonce;
    }),
    isAssociated: vi.fn<RegistryReader['isAssociated']>(async () => {
      await Promise.resolve();
      return false;
    }),
  } satisfies RegistryReader;
  const account = {
    generation: vi.fn<AccountAdapter['generation']>(() => 0n),
    subscribeChange: vi.fn<AccountAdapter['subscribeChange']>(() => vi.fn()),
    identity: vi.fn<AccountAdapter['identity']>(async () => {
      await Promise.resolve();
      return {
        address: state.snapshot.accountAddress,
        chainId: state.deployment.accountChainId,
      };
    }),
    simulate: vi.fn<AccountAdapter['simulate']>(async () => {
      await Promise.resolve();
      return undefined;
    }),
    execute: vi.fn<AccountAdapter['execute']>(async () => {
      await Promise.resolve();
      return word(66n);
    }),
    wait: vi.fn<AccountAdapter['wait']>(async (transactionHash) => {
      await Promise.resolve();
      return {
        transactionHash,
        blockHash: word(77n),
        status: 'succeeded' as const,
      };
    }),
  } satisfies AccountAdapter;
  return { ...state, reader, account };
}
