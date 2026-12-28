import { describe, expect, test } from 'vitest';
import { hashStruct } from 'viem/utils';
import {
  accountAddress,
  ethereumAddress,
  feltHash,
  FELT_PRIME,
  hash32,
  limbs,
  nonzero,
  rpcInteger,
  unsigned,
  word,
  ZERO_ACCOUNT,
} from '../src/addresses.js';
import {
  authenticatePrepared,
  deployment,
  prepareRequest,
  networkName,
  typedDigest,
  walletTypedData,
} from '../src/typed-data.js';
import {
  checkedSignature,
  encodeSigned,
  parseSignature,
  recoverSigner,
  SECP256K1_ORDER,
  signatureHex,
} from '../src/signature.js';
import {
  failure,
  providerFailure,
  confirmationUnavailable,
} from '../src/errors.js';
import type { BlockSnapshot, Signature } from '../src/protocol.js';
import { fixtures, fixtureState, firstFixture } from './fixtures.js';

describe('independent frozen oracle parity (synthetic keys only)', () => {
  for (const fixture of fixtures)
    test(fixture.id, async () => {
      const { deployment, prepared, signed } = fixtureState(fixture);
      expect(walletTypedData(prepared.typedData)).toEqual(fixture.typed_data);
      expect(JSON.stringify(walletTypedData(prepared.typedData))).toBe(
        JSON.stringify(fixture.typed_data),
      );
      expect(prepared.typedData.message.ethereumAddress).toBe(
        fixture.typed_data.message.ethereumAddress.toLowerCase(),
      );
      expect(prepared.typedData.domain.salt).toBe(deployment.registryAddress);
      expect(networkName(deployment.accountChainId)).toBe(
        fixture.typed_data.message.network,
      );
      expect(
        hashStruct({
          data: prepared.typedData.domain,
          primaryType: 'EIP712Domain',
          types: prepared.typedData.types,
        }),
      ).toBe(fixture.hashes.domain_separator);
      expect(prepared.digest).toBe(fixture.hashes.digest);
      expect(typedDigest(fixture.typed_data)).toBe(prepared.digest);
      expect(
        hashStruct({
          data: {
            ...prepared.typedData.message,
            nonce: prepared.request.nonce,
            deadline: prepared.request.deadline,
          },
          primaryType: prepared.typedData.primaryType,
          types: prepared.typedData.types,
        }),
      ).toBe(fixture.hashes.struct_hash);
      for (const encoding of [
        fixture.signature.v_0_1,
        fixture.signature.v_27_28,
        fixture.signature.erc2098,
      ]) {
        const signature = parseSignature(encoding);
        expect(signature).toEqual({
          r: BigInt(fixture.signature.r),
          s: BigInt(fixture.signature.s),
          yParity: fixture.signature.y_parity === 1,
        });
        expect(
          await recoverSigner(
            prepared.digest,
            signature,
            prepared.request.ethereumAddress,
          ),
        ).toBe(signed.recoveredAddress);
        expect(signatureHex(signature)).toBe(fixture.signature.v_27_28);
      }
      expect(encodeSigned(signed).calldata).toEqual(fixture.calldata);
      expect(encodeSigned(signed).entrypoint).toBe(fixture.entrypoint);
      expect(authenticatePrepared(prepared)).toEqual(prepared);
      expect(Object.isFrozen(prepared.typedData.types)).toBe(true);
      expect(walletTypedData(prepared.typedData)).not.toBe(prepared.typedData);
    });
});
test('lossless address/integer boundaries and checksum validation', () => {
  const e = firstFixture().typed_data.message.ethereumAddress;
  expect(ethereumAddress(e)).toBe(e.toLowerCase());
  expect(ethereumAddress(`0x${e.slice(2).toUpperCase()}`)).toBe(
    e.toLowerCase(),
  );
  for (const bad of [
    0,
    null,
    '0x1',
    '0x' + 'f'.repeat(42),
    e.replace('E', 'e'),
  ])
    expect(() => ethereumAddress(bad)).toThrow();
  expect(accountAddress(word((1n << 251n) - 1n))).toBe(word((1n << 251n) - 1n));
  expect(feltHash(word(FELT_PRIME - 1n))).toBe(word(FELT_PRIME - 1n));
  expect(hash32(word((1n << 256n) - 1n))).toBe(word((1n << 256n) - 1n));
  expect(() => accountAddress(word(1n << 251n))).toThrow();
  expect(() => feltHash(word(FELT_PRIME))).toThrow();
  for (const bad of [null, '0x1', '0x' + 'z'.repeat(64)])
    expect(() => hash32(bad)).toThrow();
  for (const bad of [-1n, 1n << 64n, 1])
    expect(() => unsigned(bad, 64)).toThrow();
  expect(() => nonzero(ZERO_ACCOUNT)).toThrow();
  expect(rpcInteger('0xABC')).toBe(2748n);
  expect(rpcInteger('0')).toBe(0n);
  for (const bad of ['01', '-1', '0x', '1.2', 1, FELT_PRIME.toString()])
    expect(() => rpcInteger(bad)).toThrow();
  const value = (1n << 255n) + 123n;
  expect(limbs(value)).toEqual(['123', (1n << 127n).toString()]);
});
test('deployment, exact requests and inclusive deadline', () => {
  const { deployment: d, snapshot, prepared } = fixtureState(firstFixture());
  for (const patch of [
    { accountChainId: 1n },
    { classHash: ZERO_ACCOUNT },
    { registryAddress: ZERO_ACCOUNT },
    { abiSha256: 'old' },
    { extra: 1 },
  ])
    expect(() => deployment({ ...d, ...patch })).toThrow();
  expect(prepareRequest(d, snapshot).request.deadline).toBe(
    snapshot.timestamp + 900n,
  );
  expect(prepareRequest(d, snapshot, snapshot.timestamp).request.deadline).toBe(
    snapshot.timestamp,
  );
  for (const deadline of [0n, snapshot.timestamp - 1n, 1n << 64n])
    expect(() => prepareRequest(d, snapshot, deadline)).toThrow();
  expect(() =>
    prepareRequest(d, { ...snapshot, timestamp: (1n << 64n) - 1n }),
  ).toThrow();
  // A link may replace another account or repeat the current one.
  for (const current of [word(1n), snapshot.accountAddress])
    expect(
      prepareRequest(d, { ...snapshot, currentAccountAddress: current })
        .typedData,
    ).toEqual(prepareRequest(d, snapshot).typedData);
  for (const patch of [
    { ethereumAddress: '0x' + '0'.repeat(40) },
    { classHash: word(2n) },
    { nonce: -1n },
    { nonce: 1n << 64n },
    { nonce: (1n << 64n) - 1n },
    { extra: 1 },
  ])
    expect(() =>
      prepareRequest(d, { ...snapshot, ...patch } as BlockSnapshot),
    ).toThrow();
  for (const patch of [
    { digest: word(1n) },
    { extra: true },
    {
      typedData: {
        ...prepared.typedData,
        message: { ...prepared.typedData.message, extra: true },
      },
    },
    { request: { ...prepared.request, nonce: 1n } },
  ])
    expect(() => authenticatePrepared({ ...prepared, ...patch })).toThrow();
  expect(typedDigest(prepared.typedData)).toBe(prepared.digest);
});
test('signature invalid lengths, scalars, parity and recovery are rejected', async () => {
  const { signed, prepared } = fixtureState(firstFixture());
  for (const bad of [
    null,
    '',
    '0xzz',
    '0x' + '0'.repeat(128),
    '0x' + '0'.repeat(132),
    firstFixture().signature.v_0_1.slice(0, -2) + '02',
    firstFixture().signature.v_0_1.slice(0, -2) + '25',
  ])
    expect(() => parseSignature(bad)).toThrow();
  for (const patch of [
    { r: 0n },
    { r: SECP256K1_ORDER },
    { s: 0n },
    { s: SECP256K1_ORDER / 2n + 1n },
    { yParity: 1 },
    { r: '1' },
    { s: '1' },
    { extra: 1 },
  ])
    expect(() =>
      checkedSignature({ ...signed.signature, ...patch } as Signature),
    ).toThrow();
  await expect(
    recoverSigner(
      prepared.digest,
      signed.signature,
      ('0x' + '1'.repeat(40)) as `0x${string}`,
    ),
  ).rejects.toMatchObject({ kind: 'invalid-signature' });
  await expect(
    recoverSigner(
      prepared.digest,
      { r: 5n, s: 1n, yParity: false },
      prepared.request.ethereumAddress,
    ),
  ).rejects.toMatchObject({ kind: 'invalid-signature' });
  expect(() =>
    encodeSigned({
      ...signed,
      recoveredAddress: ('0x' + '1'.repeat(40)) as `0x${string}`,
    }),
  ).toThrow();
});
test('error shape retains causes and never accepts spoofed SDK errors', () => {
  const owned = failure('invalid-input', 'query', 'invalid');
  expect(providerFailure(owned, 'sign')).toBe(owned);
  for (const [code, kind] of [
    [4001, 'user-rejected'],
    [4200, 'unsupported-method'],
    [-32601, 'unsupported-method'],
    [4900, 'disconnected'],
    [4901, 'disconnected'],
    [999, 'provider'],
  ] as const)
    expect(providerFailure({ code }, 'sign')).toMatchObject({
      kind,
      cause: { code },
    });
  for (const cause of [
    null,
    'failure',
    new Error('ordinary'),
    Object.assign(new Error('spoof'), { name: 'RegistryClientError' }),
  ])
    expect(providerFailure(cause, 'query')).toMatchObject({
      kind: 'provider',
      cause,
    });
  expect(confirmationUnavailable(word(5n), 'timeout')).toMatchObject({
    kind: 'confirmation-unavailable',
    stage: 'wait',
    transactionHash: word(5n),
    cause: 'timeout',
  });
});

test('every signed message/domain field and ordered type tuple is reconstructed before authorization', () => {
  for (const fixture of fixtures) {
    const { prepared } = fixtureState(fixture);
    for (const section of ['message', 'domain'] as const) {
      for (const key of Object.keys(prepared.typedData[section])) {
        const copy = structuredClone(prepared);
        const fields = copy.typedData[section] as unknown as Record<
          string,
          unknown
        >;
        fields[key] = 'tampered';
        expect(() => authenticatePrepared(copy)).toThrow();
      }
    }
    for (const key of Object.keys(prepared.typedData.types)) {
      const copy = structuredClone(prepared);
      const fields = copy.typedData.types as unknown as Record<string, unknown>;
      fields[key] = [{ name: 'ethereumAddress', type: 'bytes32' }];
      expect(() => authenticatePrepared(copy)).toThrow();
    }
  }
});

test('owned confirmation errors preserve the known hash and original cause through provider boundaries', () => {
  const cause = new Error('Wait interrupted');
  const error = confirmationUnavailable(word(66n), cause);
  expect(providerFailure(error, 'validate')).toBe(error);
  expect(error).toMatchObject({
    kind: 'confirmation-unavailable',
    stage: 'wait',
    transactionHash: word(66n),
    cause,
  });
});
