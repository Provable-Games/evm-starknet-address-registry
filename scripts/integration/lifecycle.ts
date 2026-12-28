import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { privateKeyToAccount } from 'viem/accounts';
import {
  ABI_SHA256,
  accountAddress,
  ethereumAddress,
  createRegistryClient,
  createRegistryReader,
  networkName,
  parseSignature,
  typedDigest,
  type EthereumProvider,
  type RegistryClient,
  type SignedRequest,
  type SubmissionResult,
  type TrustedDeployment,
  type TypedData,
} from '@provable-games/evm-starknet-address-registry';
import {
  loadAssociationPreview,
  type PreviewState,
} from '../../examples/client/association-preview.ts';
import {
  CHAIN_ID,
  fixedAccount,
  hex,
  localRpc,
  object,
  receipt,
  transport,
} from './transport.ts';

const manifestPath = process.argv[2];
assert(manifestPath, 'Pass the private localhost deployment manifest');
const manifest = object(
  JSON.parse(readFileSync(manifestPath, 'utf8')) as unknown,
);
assert.equal(typeof manifest.url, 'string');
const url = manifest.url as string;
const rpc = localRpc(url);
assert.equal(await rpc('starknet_specVersion'), '0.10.2');
assert.equal(BigInt(hex(await rpc('starknet_chainId'))), CHAIN_ID);
const deployed = object(manifest.deployed);
const registry = object(deployed.EthereumAddressAssociationRegistry);
const consumer = object(deployed.AssociationConsumer);
const forwarder = object(deployed.ConsumerForwarder);
const deployment: TrustedDeployment = {
  accountChainId: CHAIN_ID,
  registryAddress: accountAddress(hex(registry.contract_address)),
  classHash: hex(registry.class_hash),
  abiSha256: ABI_SHA256,
};
const nativeAccounts = await rpc('devnet_getPredeployedAccounts');
assert(Array.isArray(nativeAccounts) && nativeAccounts.length >= 3);
const fixed = nativeAccounts.map((raw: unknown) => {
  const value = object(raw);
  assert.equal(typeof value.address, 'string');
  assert.equal(typeof value.private_key, 'string');
  return fixedAccount(
    url,
    value.address as string,
    value.private_key as string,
  );
});
const first = fixed[0];
const second = fixed[1];
const third = fixed[2];
assert(first && second && third);
const reader = createRegistryReader(deployment, transport(rpc));
const clients = fixed.map(({ adapter }) =>
  createRegistryClient({ deployment, reader, account: adapter }),
);
const a = clients[0];
const b = clients[1];
assert(a && b);
const wallets = [1n, 2n, 3n].map((key) =>
  privateKeyToAccount(`0x${key.toString(16).padStart(64, '0')}`),
);
function walletAt(index: number) {
  const value = wallets[index];
  assert(value);
  return value;
}
const wallet = walletAt(0),
  wallet2 = walletAt(1),
  wallet3 = walletAt(2);
const e = ethereumAddress(wallet.address),
  e2 = ethereumAddress(wallet2.address),
  e3 = ethereumAddress(wallet3.address);
const accountA = accountAddress(hex(first.account.address)),
  accountB = accountAddress(hex(second.account.address)),
  unlinked = accountAddress(hex('0x0'));
function limbs(value: bigint): string[] {
  return [(value & ((1n << 128n) - 1n)).toString(), (value >> 128n).toString()];
}
const results: { name: string; result: unknown }[] = [];
function provider(
  key: ReturnType<typeof privateKeyToAccount>,
): EthereumProvider {
  return {
    async request({ method, params }) {
      if (method === 'eth_accounts') return [key.address];
      assert.equal(method, 'eth_signTypedData_v4');
      assert(params && typeof params[1] === 'string');
      const payload = JSON.parse(params[1]) as Parameters<
        typeof key.signTypedData
      >[0];
      return key.signTypedData(payload);
    },
    on() {
      /* Disposable software key has immutable identity. */
    },
    removeListener() {
      /* No mutable provider or wallet UI is involved. */
    },
  };
}
async function sign(
  client: RegistryClient,
  key: ReturnType<typeof privateKeyToAccount> = wallet,
): Promise<SignedRequest> {
  return client.sign(
    await client.prepareLink(ethereumAddress(key.address)),
    provider(key),
  );
}
function matched(name: string, value: SubmissionResult): void {
  assert.equal(value.receipt.status, 'succeeded');
  assert.equal(value.readback.status, 'matched');
  assert.equal(value.receipt.blockHash, value.readback.blockHash);
  results.push({ name, result: value });
}
async function block() {
  return (await transport(rpc).getBlock()).blockHash;
}
async function rejected(
  name: string,
  action: () => Promise<unknown>,
  expected: string | { kind: string; stage: string },
): Promise<void> {
  let caught = false;
  try {
    await action();
  } catch (error) {
    caught = true;
    if (typeof expected === 'string')
      assert(
        String(error).includes(expected) ||
          String(error).includes(`0x${Buffer.from(expected).toString('hex')}`),
        `${name}: ${String(error)}`,
      );
    else {
      const failure = object(error);
      assert.equal(failure.kind, expected.kind, name);
      assert.equal(failure.stage, expected.stage, name);
    }
    results.push({ name, result: { status: 'rejected', expected } });
  }
  assert(caught, `${name} unexpectedly accepted`);
}
async function rawCall(
  index: number,
  entrypoint: string,
  calldata: readonly string[],
  address = deployment.registryAddress,
) {
  const selected = fixed[index];
  assert(selected);
  const sent = object(
    await selected.account.execute([
      { contractAddress: address, entrypoint, calldata: [...calldata] },
    ]),
  );
  await selected.account.wait(hex(sent.transaction_hash));
  const confirmed = await receipt(rpc, hex(sent.transaction_hash));
  assert.equal(confirmed.status, 'succeeded');
  return confirmed;
}
async function realConsumerCall() {
  return transport(rpc).call(
    {
      contractAddress: accountAddress(hex(consumer.contract_address)),
      entrypoint: 'act',
      calldata: [e],
    },
    await block(),
  );
}
async function consumerAct(index: number, candidate: string) {
  return rawCall(
    index,
    'act',
    [candidate],
    accountAddress(hex(consumer.contract_address)),
  );
}
async function preview(
  account = accountA,
  previewReader = reader,
): Promise<PreviewState> {
  const states: PreviewState[] = [];
  await loadAssociationPreview(
    previewReader,
    account,
    e,
    await block(),
    (state) => states.push(state),
  );
  assert.equal(states.length, 2);
  assert.equal(states[0]?.status, 'loading');
  assert(states[1]);
  return states[1];
}
assert.deepEqual(await preview(), { status: 'unlinked' });
await rejected(
  'configured-class-mismatch',
  async () =>
    createRegistryReader(
      { ...deployment, classHash: hex('0x123') },
      transport(rpc),
    ).getStarknetAddress(e, await block()),
  { kind: 'deployment-mismatch', stage: 'query' },
);
const link = await sign(a);
assert.equal(
  link.prepared.typedData.message.network,
  networkName(deployment.accountChainId),
);
assert.equal(link.prepared.typedData.domain.salt, deployment.registryAddress);
matched('initial-link', await a.submit([link]));
assert.deepEqual(await preview(), { status: 'linked' });
assert.deepEqual(await preview(`0x${accountA.slice(2).toUpperCase()}`), {
  status: 'linked',
});
assert.deepEqual(await preview(accountB), {
  status: 'linked-elsewhere',
  linkedAccount: accountA,
});
await rejected(
  'zero-immediate-caller',
  async () => realConsumerCall(),
  'CONSUMER_ZERO_CALLER',
);
await consumerAct(0, e);
results.push({ name: 'allowed-linked', result: 'accepted' });
await rejected(
  'allowed-unlinked',
  () => consumerAct(0, '0x123'),
  'CONSUMER_NOT_ASSOCIATED',
);
await rejected(
  'wrong-caller',
  () => consumerAct(1, e),
  'CONSUMER_NOT_ASSOCIATED',
);
await rejected(
  'zero-candidate',
  () => consumerAct(0, '0x0'),
  'CONSUMER_ZERO_CANDIDATE',
);
await rejected(
  'forwarded-caller',
  () =>
    rawCall(
      0,
      'forward',
      [String(consumer.contract_address), e],
      accountAddress(hex(forwarder.contract_address)),
    ),
  'CONSUMER_NOT_ASSOCIATED',
);
await rejected(
  'link-replay',
  () => rawCall(0, 'link', a.encode(link).calldata),
  'AR_BAD_SIGNATURE',
);
matched(
  'multiwallet-batch',
  await a.submit([await sign(a, wallet2), await sign(a, wallet3)]),
);
for (const address of [e, e2, e3])
  assert(await reader.isAssociated(address, accountA, await block()));
await rejected(
  'linked-disallowed',
  () => consumerAct(0, e2),
  'CONSUMER_NOT_ALLOWED',
);
await rejected(
  'unlink-by-another-account',
  () => rawCall(1, 'unlink', b.buildUnlinkCall(e2).calldata),
  'AR_NOT_LINKED',
);
matched('selective-unlink', await a.unlink(e2));
assert(await reader.isAssociated(e3, accountA, await block()));
await rejected(
  'unlink-twice',
  () => rawCall(0, 'unlink', a.buildUnlinkCall(e2).calldata),
  'AR_NOT_LINKED',
);
// A new link replaces the earlier account, which takes no part.
const pending = await sign(a);
matched('replace-with-another-account', await b.submit([await sign(b)]));
await rejected(
  'replaced-account-cannot-act',
  () => consumerAct(0, e),
  'CONSUMER_NOT_ASSOCIATED',
);
await consumerAct(1, e);
await rejected(
  'pending-signature-stopped-by-newer-link',
  () => rawCall(0, 'link', a.encode(pending).calldata),
  'AR_BAD_SIGNATURE',
);
await rejected('stale-pending-request', () => a.submit([pending]), {
  kind: 'stale-request',
  stage: 'validate',
});
matched('unlink-by-current-account', await b.unlink(e));
await rejected(
  'unlinked-account-cannot-act',
  () => consumerAct(1, e),
  'CONSUMER_NOT_ASSOCIATED',
);
const fresh = await sign(a);
const validCall = a.encode(fresh);
const typed = fresh.prepared.typedData;
/** Signs an altered message exactly as a wallet would, then submits it with canonical calldata. */
async function altered(
  name: string,
  change: {
    readonly domain?: object;
    readonly message?: object;
  },
  expected = 'AR_BAD_SIGNATURE',
): Promise<void> {
  const data = {
    ...typed,
    domain: { ...typed.domain, ...change.domain },
    message: { ...typed.message, ...change.message },
  } as TypedData;
  const signature = parseSignature(
    await wallet.sign({ hash: typedDigest(data) }),
  );
  await rejected(
    name,
    () =>
      rawCall(0, 'link', [
        e,
        data.message.deadline,
        ...limbs(signature.r),
        ...limbs(signature.s),
        Number(signature.yParity).toString(),
      ]),
    expected,
  );
}
await altered('future-nonce', {
  message: { nonce: (fresh.prepared.request.nonce + 1n).toString() },
});
await altered('stale-nonce', { message: { nonce: '0' } });
await altered('expired-deadline', { message: { deadline: '1' } }, 'AR_EXPIRED');
await altered('wrong-network', { message: { network: 'Starknet mainnet' } });
await altered('wrong-account', { message: { starknetAccount: accountB } });
await altered('wrong-signed-address', { message: { ethereumAddress: e2 } });
await altered('wrong-domain-name', { domain: { name: 'Another Registry' } });
await altered('wrong-domain-version', { domain: { version: '2' } });
await altered('wrong-registry', { domain: { salt: accountA } });
// Native malformed values must fail decoding, before application signature checks.
for (const [name, index, value, expected] of [
  ['zero-address', 0, '0', 'AR_BAD_SIGNATURE'],
  // Core derives this address for a signature that needs no key.
  [
    'keyless-address',
    0,
    '0x3f17f1962b36e491b30a40b2405849e597ba5fb5',
    'AR_BAD_SIGNATURE',
  ],
  ['invalid-native-address', 0, (1n << 160n).toString(), 'param #1'],
  ['changed-deadline', 1, '9999999999', 'AR_BAD_SIGNATURE'],
  ['invalid-native-deadline', 1, (1n << 64n).toString(), 'param #2'],
  ['changed-r', 2, '1', 'AR_BAD_SIGNATURE'],
] as const) {
  const calldata = [...validCall.calldata];
  calldata[index] = value;
  await rejected(name, () => rawCall(0, 'link', calldata), expected);
}
await rejected(
  'truncated-calldata',
  () => rawCall(0, 'link', validCall.calldata.slice(0, -1)),
  'param #3',
);
await rejected(
  'wrong-link-caller',
  () => rawCall(1, 'link', validCall.calldata),
  'AR_BAD_SIGNATURE',
);
for (const [name, r, s, parity] of [
  [
    'high-s',
    fresh.signature.r,
    0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n -
      fresh.signature.s,
    !fresh.signature.yParity,
  ],
  ['zero-r', 0n, fresh.signature.s, fresh.signature.yParity],
  [
    'wrong-parity',
    fresh.signature.r,
    fresh.signature.s,
    !fresh.signature.yParity,
  ],
] as const) {
  const calldata = [
    ...validCall.calldata.slice(0, 2),
    ...limbs(r),
    ...limbs(s),
    Number(parity).toString(),
  ];
  await rejected(name, () => rawCall(0, 'link', calldata), 'AR_BAD_SIGNATURE');
}
assert.equal(await reader.getStarknetAddress(e, await block()), unlinked);
matched('unchanged-request-still-links', await a.submit([fresh]));
// SDK success classification survives a later transport read failure at the real receipt block.
let failRead = false;
const realTransport = transport(rpc);
const failingReader = createRegistryReader(deployment, {
  ...realTransport,
  async call(call, hash) {
    if (failRead) throw new Error('injected post-confirmation read outage');
    return realTransport.call(call, hash);
  },
});
const outageClient = createRegistryClient({
  deployment,
  reader: failingReader,
  account: {
    ...first.adapter,
    async wait(hash) {
      const value = await first.adapter.wait(hash);
      failRead = true;
      return value;
    },
  },
});
const outage = await outageClient.unlink(e);
assert.equal(outage.receipt.status, 'succeeded');
assert.equal(outage.readback.status, 'unavailable');
assert.equal(outage.receipt.blockHash, outage.readback.blockHash);
results.push({ name: 'receipt-read-outage', result: outage });
assert.equal(await reader.getStarknetAddress(e, await block()), unlinked);
// A valid successful receipt is retained even when a faulty later read contradicts it.
let mismatchRead = false;
const mismatchingReader = createRegistryReader(deployment, {
  ...realTransport,
  async call(call, hash) {
    if (mismatchRead && call.entrypoint === 'get_starknet_address')
      return ['0x0'];
    return realTransport.call(call, hash);
  },
});
const mismatchClient = createRegistryClient({
  deployment,
  reader: mismatchingReader,
  account: {
    ...first.adapter,
    async wait(hash) {
      const value = await first.adapter.wait(hash);
      mismatchRead = true;
      return value;
    },
  },
});
const mismatch = await mismatchClient.submit([await sign(mismatchClient)]);
assert.equal(mismatch.receipt.status, 'succeeded');
assert.equal(mismatch.readback.status, 'mismatch');
assert.equal(mismatch.receipt.blockHash, mismatch.readback.blockHash);
assert(await reader.isAssociated(e, accountA, mismatch.receipt.blockHash));
results.push({ name: 'receipt-read-mismatch', result: mismatch });
const failed = await preview(accountA, failingReader);
assert.equal(failed.status, 'error');
const output = join(dirname(manifestPath), 'lifecycle-results.json');
assert(
  results.length >= 43,
  'Integration must execute a nonempty complete case set',
);
writeFileSync(
  output,
  JSON.stringify(
    { softwareSignerOnly: true, checks: results },
    (_, value: unknown) =>
      typeof value === 'bigint' ? value.toString() : value,
    2,
  ),
);
console.log(
  `PASS ${String(results.length)} real local integration checks; ${output}`,
);
