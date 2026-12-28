use contracts::interface::{
    IAddressRegistryDispatcher, IAddressRegistryDispatcherTrait, IAddressRegistrySafeDispatcher,
    IAddressRegistrySafeDispatcherTrait,
};
use snforge_std::cheatcodes::events::Event;
use snforge_std::{
    EventSpyTrait, spy_events, start_cheat_block_timestamp, start_cheat_caller_address,
};
use starknet::ContractAddress;
use crate::helpers::{deploy, eth, link, message, sign_message};

#[test]
fn link_replace_and_unlink() {
    let registry = deploy('SN_MAIN');
    let reader = IAddressRegistryDispatcher { contract_address: registry };
    let a = 111.try_into().unwrap();
    let b = 222.try_into().unwrap();
    link(registry, 'SN_MAIN', 1, a);
    link(registry, 'SN_MAIN', 2, a);
    assert(reader.is_associated(eth(1), a) && reader.is_associated(eth(2), a), 'MANY_ADDRESSES');

    link(registry, 'SN_MAIN', 1, b);
    assert(reader.get_starknet_address(eth(1)) == b, 'REPLACED');
    assert(!reader.is_associated(eth(1), a), 'OLD_LINK_GONE');
    assert(reader.get_starknet_address(eth(2)) == a, 'OTHER_ADDRESS_KEPT');
    assert(reader.get_nonce(eth(1)) == 2, 'NONCE');

    reader.unlink(eth(1));
    assert(reader.get_starknet_address(eth(1)) == 0.try_into().unwrap(), 'UNLINKED');
    assert(reader.get_nonce(eth(1)) == 2, 'UNLINK_KEEPS_NONCE');

    link(registry, 'SN_MAIN', 1, b);
    let mut spy = spy_events();
    link(registry, 'SN_MAIN', 1, b);
    let event = |name: felt252, account: ContractAddress| {
        (registry, Event { keys: array![name, eth(1).into(), account.into()], data: array![] })
    };
    assert(
        spy
            .get_events()
            .events == array![event(selector!("Unlinked"), b), event(selector!("Linked"), b)],
        'SAME_ACCOUNT_EVENTS',
    );
    assert(reader.is_associated(eth(1), b), 'SAME_ACCOUNT_AGAIN');
    assert(reader.get_nonce(eth(1)) == 4, 'SAME_ACCOUNT_NONCE');
}

#[test]
fn the_zero_account_is_never_associated() {
    let registry = deploy('SN_MAIN');
    let reader = IAddressRegistryDispatcher { contract_address: registry };
    let zero = 0.try_into().unwrap();
    assert(!reader.is_associated(eth(1), zero), 'UNLINKED_ZERO');
    link(registry, 'SN_MAIN', 1, 111.try_into().unwrap());
    assert(!reader.is_associated(eth(1), zero), 'LINKED_ZERO');
}

#[test]
fn deadline_is_inclusive_and_may_be_the_maximum() {
    let registry = deploy('SN_SEPOLIA');
    let reader = IAddressRegistryDispatcher { contract_address: registry };
    let account = 111.try_into().unwrap();
    start_cheat_caller_address(registry, account);
    for deadline in array![100, 0xffffffffffffffff] {
        let mut signed = message(registry, 'SN_SEPOLIA', 1, account);
        signed.deadline = deadline;
        start_cheat_block_timestamp(registry, deadline);
        reader.link(eth(1), deadline, sign_message(1, signed));
    }
    assert(reader.get_nonce(eth(1)) == 2, 'BOTH_ACCEPTED');
}

#[test]
#[feature("safe_dispatcher")]
fn only_the_linked_account_can_unlink() {
    let registry = deploy('SN_MAIN');
    let reader = IAddressRegistryDispatcher { contract_address: registry };
    let safe = IAddressRegistrySafeDispatcher { contract_address: registry };
    let a = 111.try_into().unwrap();
    let not_linked = array!['AR_NOT_LINKED', 'ENTRYPOINT_FAILED'];
    link(registry, 'SN_MAIN', 1, a);
    for caller in array![222, 0] {
        start_cheat_caller_address(registry, caller.try_into().unwrap());
        assert(safe.unlink(eth(1)).unwrap_err() == not_linked, 'OTHER_CALLER');
        assert(safe.unlink(eth(2)).unwrap_err() == not_linked, 'NEVER_LINKED');
    }
    assert(reader.is_associated(eth(1), a), 'STILL_LINKED');
    start_cheat_caller_address(registry, a);
    reader.unlink(eth(1));
    assert(safe.unlink(eth(1)).unwrap_err() == not_linked, 'TWICE');
}
