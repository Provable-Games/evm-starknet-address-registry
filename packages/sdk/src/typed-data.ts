import { getAddress, hashTypedData } from 'viem/utils';
import {
  accountAddress,
  ethereumAddress,
  feltHash,
  hash32,
  nonzero,
  unsigned,
} from './addresses.js';
import { exactKeys, failure, requireInput } from './errors.js';
import type {
  BlockSnapshot,
  Hash32,
  NetworkName,
  PreparedRequest,
  TrustedDeployment,
  TypedData,
} from './protocol.js';

export const ABI_SHA256 =
  '24bdf21389adf0c38e5ede730be0eedb1ffdf808fe117a4127862945d2c6f7de';
const types = {
  EIP712Domain: [
    { name: 'name', type: 'string' },
    { name: 'version', type: 'string' },
    { name: 'salt', type: 'bytes32' },
  ],
  LinkStarknetAccount: [
    { name: 'ethereumAddress', type: 'address' },
    { name: 'starknetAccount', type: 'bytes32' },
    { name: 'network', type: 'string' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint256' },
  ],
} as const;
/** The Starknet network name that the wallet shows and signs. */
export function networkName(accountChainId: bigint): NetworkName {
  if (accountChainId === 0x534e5f4d41494en) return 'Starknet mainnet';
  requireInput(
    accountChainId === 0x534e5f5345504f4c4941n,
    'Unsupported Starknet chain',
  );
  return 'Starknet Sepolia';
}
export function deployment(value: TrustedDeployment): TrustedDeployment {
  exactKeys(value, [
    'accountChainId',
    'registryAddress',
    'classHash',
    'abiSha256',
  ]);
  networkName(value.accountChainId);
  requireInput(value.abiSha256 === ABI_SHA256, 'Unsupported ABI identity');
  return {
    ...value,
    registryAddress: nonzero(accountAddress(value.registryAddress)),
    classHash: nonzero(feltHash(value.classHash)),
  };
}
export function checkedSnapshot(
  d: TrustedDeployment,
  value: BlockSnapshot,
): BlockSnapshot {
  exactKeys(value, [
    'blockHash',
    'timestamp',
    'classHash',
    'ethereumAddress',
    'accountAddress',
    'currentAccountAddress',
    'nonce',
  ]);
  requireInput(
    feltHash(value.classHash) === d.classHash,
    'Registry class identity changed',
  );
  return {
    blockHash: feltHash(value.blockHash),
    timestamp: unsigned(value.timestamp, 64),
    classHash: feltHash(value.classHash),
    ethereumAddress: ethereumAddress(value.ethereumAddress),
    accountAddress: nonzero(accountAddress(value.accountAddress)),
    currentAccountAddress: accountAddress(value.currentAccountAddress),
    nonce: unsigned(value.nonce, 64),
  };
}
export function prepareRequest(
  dInput: TrustedDeployment,
  snapshotInput: BlockSnapshot,
  deadlineInput?: bigint,
): PreparedRequest {
  const d = deployment(dInput),
    snapshot = checkedSnapshot(d, snapshotInput),
    deadline = unsigned(deadlineInput ?? snapshot.timestamp + 900n, 64);
  if (deadline < snapshot.timestamp)
    throw failure('expired', 'prepare', 'Request deadline has passed');
  // Linking advances the nonce, so the contract can't use the last one.
  requireInput(snapshot.nonce < (1n << 64n) - 1n, 'Nonce is exhausted');
  const request = {
    ethereumAddress: nonzero(snapshot.ethereumAddress),
    accountAddress: snapshot.accountAddress,
    nonce: snapshot.nonce,
    deadline,
  };
  const typedData: TypedData = {
    types,
    primaryType: 'LinkStarknetAccount',
    domain: {
      name: 'Starknet Address Registry',
      version: '1',
      salt: d.registryAddress,
    },
    message: {
      ethereumAddress: request.ethereumAddress,
      starknetAccount: request.accountAddress,
      network: networkName(d.accountChainId),
      nonce: request.nonce.toString(),
      deadline: deadline.toString(),
    },
  };
  return immutable({
    deployment: d,
    snapshot,
    request,
    typedData,
    digest: typedDigest(typedData),
  });
}
export function typedDigest(typedData: TypedData): Hash32 {
  return hashTypedData<Record<string, unknown>, string>({ ...typedData });
}
/** Detached wallet/display representation; internal requests always retain lowercase addresses. */
export function walletTypedData(typedData: TypedData): TypedData {
  const copy = JSON.parse(JSON.stringify(typedData)) as TypedData;
  return {
    ...copy,
    message: {
      ...copy.message,
      ethereumAddress: getAddress(
        ethereumAddress(copy.message.ethereumAddress),
      ),
    },
  };
}
function equalData(left: unknown, right: unknown): boolean {
  if (
    typeof left !== 'object' ||
    left === null ||
    typeof right !== 'object' ||
    right === null
  )
    return left === right;
  const a = Object.entries(left),
    b = Object.entries(right);
  return (
    a.length === b.length &&
    a.every(
      ([key, value]) =>
        Object.hasOwn(right, key) &&
        equalData(value, (right as Record<string, unknown>)[key]),
    )
  );
}
export function authenticatePrepared(input: PreparedRequest): PreparedRequest {
  const expected = prepareRequest(
    input.deployment,
    input.snapshot,
    input.request.deadline,
  );
  requireInput(
    equalData(input, expected),
    'Prepared request is not the exact authenticated message',
  );
  hash32(input.digest);
  return expected;
}

function immutable<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const member of Object.values(value)) immutable(member);
    Object.freeze(value);
  }
  return value;
}
