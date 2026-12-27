"""Derive regression inputs from frozen independent vectors, never compute expected hashes."""
import json
from pathlib import Path

from generated_output import write_generated

ROOT = Path(__file__).resolve().parents[1]
VECTORS = json.loads((ROOT / 'protocol/vectors.json').read_text())['vectors']

lines = ['// Generated inputs from frozen independent protocol/vectors.json; expected hashes are not recomputed.',
         'use contracts::eip712;']
for index, vector in enumerate(VECTORS):
    message = vector['typed_data']['message']
    hashes = vector['hashes']
    lines += [
        '#[test]', f'fn golden_{index}() {{',
        f"    let network = eip712::network('{vector['account_chain']}');",
        f"    assert(network == {json.dumps(message['network'])}, 'NETWORK');",
        f"    let domain = eip712::domain_separator({vector['typed_data']['domain']['salt']}.try_into().unwrap());",
        f"    assert(domain == {hashes['domain_separator']}, 'DOMAIN');",
        f"    let message = eip712::link_hash({message['ethereumAddress']}.try_into().unwrap(), "
        f"{message['starknetAccount']}.try_into().unwrap(), @network, {message['nonce']}, {message['deadline']});",
        f"    assert(message == {hashes['struct_hash']}, 'STRUCT');",
        f"    assert(eip712::digest(domain, message) == {hashes['digest']}, 'DIGEST');", '}']
write_generated(ROOT / 'contracts/tests/test_golden.cairo', '\n'.join(lines) + '\n')
