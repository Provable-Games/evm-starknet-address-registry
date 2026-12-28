import { expect, test, vi } from 'vitest';
import { createRegistryReader } from '../src/queries.js';
import type { RegistryTransport } from '../src/queries.js';
import { word, ZERO_ACCOUNT, FELT_PRIME } from '../src/addresses.js';
import { fixtureState, fixtures, firstFixture } from './fixtures.js';
function transportMock(fixture = firstFixture()) {
  const state = fixtureState(fixture);
  const handlers: Record<
    string,
    (calldata: readonly string[]) => readonly string[]
  > = {
    get_starknet_address: () => [
      BigInt(state.snapshot.currentAccountAddress).toString(),
    ],
    get_nonce: () => [state.snapshot.nonce.toString()],
    is_associated: () => ['0'],
  };
  const transport = {
    getBlock: vi.fn<RegistryTransport['getBlock']>(async () => {
      await Promise.resolve();
      return {
        blockHash: state.snapshot.blockHash,
        timestamp: state.snapshot.timestamp,
      };
    }),
    getChainId: vi.fn<RegistryTransport['getChainId']>(async () => {
      await Promise.resolve();
      return state.deployment.accountChainId;
    }),
    getClassHash: vi.fn<RegistryTransport['getClassHash']>(async () => {
      await Promise.resolve();
      return state.deployment.classHash;
    }),
    call: vi.fn<RegistryTransport['call']>(async (call) => {
      await Promise.resolve();
      const handler = handlers[call.entrypoint];
      if (!handler) throw new Error('Unknown mocked entrypoint');
      return handler(call.calldata);
    }),
  };
  return {
    ...state,
    transport,
    handlers,
    reader: createRegistryReader(state.deployment, transport),
  };
}
for (const fixture of fixtures)
  test(`snapshot reads the complete current state: ${fixture.id}`, async () => {
    const m = transportMock(fixture);
    expect(
      await m.reader.snapshot(
        m.deployment,
        m.snapshot.ethereumAddress,
        m.snapshot.accountAddress,
      ),
    ).toEqual(m.snapshot);
  });
test('all reads send exact calldata to the concrete block and preserve full widths', async () => {
  const m = transportMock(),
    e = m.snapshot.ethereumAddress,
    a = m.snapshot.accountAddress,
    b = m.snapshot.blockHash,
    maximumAccount = (1n << 251n) - 1n,
    maximumNonce = (1n << 64n) - 1n;
  expect(await m.reader.getStarknetAddress(e, b)).toBe(ZERO_ACCOUNT);
  m.handlers.get_starknet_address = () => [maximumAccount.toString()];
  expect(await m.reader.getStarknetAddress(e, b)).toBe(word(maximumAccount));
  m.handlers.get_nonce = () => [maximumNonce.toString()];
  expect(await m.reader.getNonce(e, b)).toBe(maximumNonce);
  m.transport.call.mockClear();
  expect(await m.reader.isAssociated(e, a, b)).toBe(false);
  m.handlers.is_associated = () => ['1'];
  expect(await m.reader.isAssociated(e, a, b)).toBe(true);
  for (const call of m.transport.call.mock.calls)
    expect(call).toEqual([
      {
        contractAddress: m.deployment.registryAddress,
        entrypoint: 'is_associated',
        calldata: [BigInt(e).toString(), BigInt(a).toString()],
      },
      b,
    ]);
  expect(m.transport.call).toHaveBeenCalledTimes(2);
  expect(await m.reader.snapshot(m.deployment, e, a, b)).toMatchObject({
    blockHash: b,
    nonce: maximumNonce,
  });
});
test('chain and class spoofing rejects before any registry read', async () => {
  for (const [mode, kind] of [
    ['chain', 'deployment-mismatch'],
    ['class', 'deployment-mismatch'],
    ['class-range', 'invalid-input'],
    ['failure', 'provider'],
  ] as const) {
    const m = transportMock();
    if (mode === 'chain') m.transport.getChainId.mockResolvedValue(1n);
    else if (mode === 'failure')
      m.transport.getClassHash.mockRejectedValue({ message: 'offline' });
    else
      m.transport.getClassHash.mockResolvedValue(
        word(mode === 'class' ? 999n : FELT_PRIME),
      );
    await expect(
      m.reader.getStarknetAddress(
        m.snapshot.ethereumAddress,
        m.snapshot.blockHash,
      ),
    ).rejects.toMatchObject({ kind });
    expect(m.transport.call).not.toHaveBeenCalled();
  }
});
test('malformed or failed RPC and block mismatch never become an unlinked result', async () => {
  const m = transportMock(),
    e = m.snapshot.ethereumAddress,
    a = m.snapshot.accountAddress,
    b = m.snapshot.blockHash;
  for (const values of [
    [],
    ['1', '2'],
    ['01'],
    [FELT_PRIME.toString()],
    [(1n << 251n).toString()],
  ]) {
    m.handlers.get_starknet_address = () => values;
    await expect(m.reader.getStarknetAddress(e, b)).rejects.toThrow();
  }
  m.transport.call.mockResolvedValueOnce(null as unknown as string[]);
  await expect(m.reader.getNonce(e, b)).rejects.toThrow();
  for (const values of [[], ['1', '0'], [(1n << 64n).toString()]]) {
    m.handlers.get_nonce = () => values;
    await expect(m.reader.getNonce(e, b)).rejects.toThrow();
  }
  for (const values of [[], ['2'], ['1', '1']]) {
    m.handlers.is_associated = () => values;
    await expect(m.reader.isAssociated(e, a, b)).rejects.toThrow();
  }
  const cause = Object.assign(new Error('RPC failed'), { code: -999 });
  m.transport.call.mockRejectedValueOnce(cause);
  await expect(m.reader.isAssociated(e, a, b)).rejects.toMatchObject({ cause });
  await expect(
    m.reader.snapshot({ ...m.deployment, classHash: word(999n) }, e, a),
  ).rejects.toThrow();
  m.transport.getBlock.mockResolvedValueOnce({
    blockHash: word(999n),
    timestamp: 1n,
  });
  await expect(m.reader.snapshot(m.deployment, e, a, b)).rejects.toThrow();
  m.transport.getBlock.mockRejectedValueOnce(cause);
  await expect(m.reader.snapshot(m.deployment, e, a)).rejects.toMatchObject({
    cause,
  });
});

test('trusted tuple comparison is by canonical field values, independent of object key order', async () => {
  const m = transportMock();
  const reversed = Object.fromEntries(
    Object.entries(m.deployment).reverse(),
  ) as unknown as typeof m.deployment;
  await expect(
    m.reader.snapshot(
      reversed,
      m.snapshot.ethereumAddress,
      m.snapshot.accountAddress,
    ),
  ).resolves.toMatchObject({ blockHash: m.snapshot.blockHash });
});

test('same-block authentication shares only in-flight checks and retries every later operation', async () => {
  const m = transportMock(),
    e = m.snapshot.ethereumAddress,
    b = m.snapshot.blockHash;
  await Promise.all([
    m.reader.getStarknetAddress(e, b),
    m.reader.getNonce(e, b),
  ]);
  expect(m.transport.getChainId).toHaveBeenCalledTimes(1);
  expect(m.transport.getClassHash).toHaveBeenCalledTimes(1);
  await m.reader.getNonce(e, b);
  expect(m.transport.getChainId).toHaveBeenCalledTimes(2);
  m.transport.getChainId.mockResolvedValue(0n);
  const failed = await Promise.allSettled([
    m.reader.getStarknetAddress(e, b),
    m.reader.getNonce(e, b),
  ]);
  expect(failed.map((result) => result.status)).toEqual([
    'rejected',
    'rejected',
  ]);
  expect(m.transport.getChainId).toHaveBeenCalledTimes(3);
  m.transport.getChainId.mockResolvedValue(m.deployment.accountChainId);
  await m.reader.getNonce(e, b);
  expect(m.transport.getChainId).toHaveBeenCalledTimes(4);
  const other = word(987n);
  await Promise.all([m.reader.getNonce(e, b), m.reader.getNonce(e, other)]);
  expect(m.transport.getChainId).toHaveBeenCalledTimes(6);
  expect(m.transport.getClassHash).toHaveBeenLastCalledWith(
    m.deployment.registryAddress,
    other,
  );
});

test('interleaved blocks share each in-flight authentication and clear both entries', async () => {
  const m = transportMock(),
    e = m.snapshot.ethereumAddress,
    a = m.snapshot.blockHash,
    b = word(987n);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  m.transport.getChainId.mockImplementation(async () => {
    await pending;
    return m.deployment.accountChainId;
  });
  const reads = [
    m.reader.getNonce(e, a),
    m.reader.getNonce(e, b),
    m.reader.getNonce(e, a),
  ];
  expect(m.transport.getChainId).toHaveBeenCalledTimes(2);
  release();
  await Promise.all(reads);
  await m.reader.getNonce(e, a);
  expect(m.transport.getChainId).toHaveBeenCalledTimes(3);
});
