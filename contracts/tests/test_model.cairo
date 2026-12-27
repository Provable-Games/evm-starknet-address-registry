use contracts::interface::{IAddressRegistryDispatcher, IAddressRegistryDispatcherTrait};
use core::dict::{Felt252Dict, Felt252DictTrait};
use snforge_std::start_cheat_caller_address;
use crate::helpers::{deploy, eth, link};

/// Random links and unlinks against an independent model of three wallets and three accounts.
#[test]
#[fuzzer]
fn seeded_state_machine(sequence: u128) {
    let registry = deploy('SN_SEPOLIA');
    let reader = IAddressRegistryDispatcher { contract_address: registry };
    let mut accounts: Felt252Dict<felt252> = Default::default();
    let mut nonces: Felt252Dict<u64> = Default::default();
    let mut entropy = sequence;
    for step in 0..12_u32 {
        let key: felt252 = (entropy % 3 + 1).into();
        entropy /= 3;
        let account: felt252 = (entropy % 3 + 1).into();
        entropy /= 3;
        let unlink = entropy % 3 == 0;
        entropy /= 3;
        let current = accounts.get(key);
        if !unlink {
            link(registry, 'SN_SEPOLIA', key.into(), account.try_into().unwrap());
            accounts.insert(key, account);
            nonces.insert(key, nonces.get(key) + 1);
        } else if current != 0 {
            start_cheat_caller_address(registry, current.try_into().unwrap());
            reader.unlink(eth(key.into()));
            accounts.insert(key, 0);
        }
        for wallet in array![1, 2, 3] {
            let ethereum = eth(wallet.into());
            let expected = accounts.get(wallet);
            let mut matches = reader.get_nonce(ethereum) == nonces.get(wallet)
                && reader.get_starknet_address(ethereum).into() == expected;
            for candidate in array![0, 1, 2, 3] {
                matches = matches
                    && reader
                        .is_associated(
                            ethereum, candidate.try_into().unwrap(),
                        ) == (expected != 0 && expected == candidate);
            }
            assert!(matches, "state model mismatch sequence={} step={}", sequence, step);
        };
    }
}
