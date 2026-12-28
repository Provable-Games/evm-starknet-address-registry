"""Freeze test inputs directly from independent vectors, with explicit test-only state seeding."""
import json
from pathlib import Path

from generated_output import write_generated

ROOT = Path(__file__).resolve().parents[1]
VECTORS = json.loads((ROOT / 'protocol/vectors.json').read_text())
REGISTRY = VECTORS['vectors'][0]['typed_data']['domain']['salt']


def array(values):
    return 'array![' + ', '.join(map(str, values)) + ']'


def store(name, key, value):
    return f'    store(registry, map_entry_address(selector!("{name}"), {array([key])}.span()), {array([value])}.span());'


lines = ['// Generated from independent protocol/vectors.json; storage seeding is test-only.',
         'use contracts::interface::{IAddressRegistryDispatcher, IAddressRegistryDispatcherTrait};',
         'use snforge_std::cheatcodes::events::Event;',
         'use snforge_std::cheatcodes::storage::{map_entry_address, store};',
         'use snforge_std::{ContractClassTrait, DeclareResultTrait, EventSpyTrait, declare, spy_events, '
         'start_cheat_block_timestamp_global, start_cheat_caller_address, start_cheat_chain_id_global};',
         'use starknet::{ContractAddress, SyscallResultTrait};']
for vector in [*VECTORS['vectors'], *VECTORS['unsigned_vectors']]:
    expected = vector['expected']
    ethereum = vector['calldata'][0]
    events = ', '.join(f"(registry, Event {{ keys: {array(event['keys'])}, data: {array(event['data'])} }})"
                       for event in expected['events'])
    lines += [
        '#[test]', f"fn execute_{vector['id'].replace('-', '_')}() {{",
        f"    start_cheat_chain_id_global('{vector['account_chain']}');",
        '    start_cheat_block_timestamp_global(100);',
        f'    let registry: ContractAddress = {REGISTRY}.try_into().unwrap();',
        '    let class = declare("EthereumAddressAssociationRegistry").unwrap_syscall().contract_class();',
        '    class.deploy_at(@array![], registry).unwrap_syscall();',
        store('accounts', ethereum, expected['account_before']),
        store('nonces', ethereum, expected['nonce_before']),
        f"    start_cheat_caller_address(registry, {vector['caller']}.try_into().unwrap());",
        '    let mut spy = spy_events();',
        f"    starknet::syscalls::call_contract_syscall(registry, {vector['selector']}, "
        f"{array(vector['calldata'])}.span()).unwrap_syscall();",
        '    let reader = IAddressRegistryDispatcher { contract_address: registry };',
        f'    let ethereum = {ethereum}.try_into().unwrap();',
        f"    assert(reader.get_starknet_address(ethereum) == {expected['account_after']}.try_into().unwrap(), 'GOLD_ACCOUNT');",
        f"    assert(reader.get_nonce(ethereum) == {expected['nonce_after']}, 'GOLD_NONCE');",
        f"    assert(spy.get_events().events == array![{events}], 'GOLD_EVENTS');", '}']
write_generated(ROOT / 'contracts/tests/test_golden_execution.cairo', '\n'.join(lines) + '\n')
