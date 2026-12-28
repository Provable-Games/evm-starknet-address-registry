//! Test-only setup; the resource report isolates the one named registry call.
use contracts::interface::{
    IAddressRegistryDispatcher, IAddressRegistryDispatcherTrait, IAddressRegistrySafeDispatcher,
    IAddressRegistrySafeDispatcherTrait,
};
use snforge_std::start_cheat_caller_address;
use starknet::ContractAddress;
use starknet::secp256_trait::Signature;
use crate::helpers::{DEADLINE, deploy, eth, link, message, sign_message};

pub const A: ContractAddress = 111.try_into().unwrap();
pub const B: ContractAddress = 222.try_into().unwrap();

fn setup() -> IAddressRegistryDispatcher {
    IAddressRegistryDispatcher { contract_address: deploy('SN_MAIN') }
}
fn signed(registry: ContractAddress) -> Signature {
    let signature = sign_message(1, message(registry, 'SN_MAIN', 1, A));
    start_cheat_caller_address(registry, A);
    signature
}
/// The setup's own link is also named `link`, so a replaced link is seeded in storage.
pub fn measure_link(previous: Option<ContractAddress>) {
    let registry = setup();
    if let Some(previous) = previous {
        let ethereum: felt252 = eth(1).into();
        snforge_std::store(
            registry.contract_address,
            snforge_std::map_entry_address(selector!("accounts"), array![ethereum].span()),
            array![previous.into()].span(),
        );
    }
    let signature = signed(registry.contract_address);
    registry.link(eth(1), DEADLINE, signature);
}
#[feature("safe_dispatcher")]
pub fn measure_rejected_link() {
    let registry = setup();
    let mut signature = signed(registry.contract_address);
    signature.r = 0;
    let safe = IAddressRegistrySafeDispatcher { contract_address: registry.contract_address };
    let failure = safe.link(eth(1), DEADLINE, signature).unwrap_err();
    assert(*failure.at(0) == 'AR_BAD_SIGNATURE', 'RESOURCE_REJECT');
}
pub fn measure_unlink() {
    let registry = setup();
    link(registry.contract_address, 'SN_MAIN', 1, A);
    registry.unlink(eth(1));
}
pub fn measure_check(candidate: ContractAddress) {
    let registry = setup();
    link(registry.contract_address, 'SN_MAIN', 1, A);
    assert(registry.is_associated(eth(1), candidate) == (candidate == A), 'RESOURCE_CHECK');
}
pub fn measure_lookup() {
    let registry = setup();
    link(registry.contract_address, 'SN_MAIN', 1, A);
    assert(registry.get_starknet_address(eth(1)) == A, 'RESOURCE_LOOKUP');
}
/// Signing a link reads the nonce too, so this case seeds storage instead of linking.
pub fn measure_nonce() {
    let registry = setup();
    let ethereum: felt252 = eth(1).into();
    snforge_std::store(
        registry.contract_address,
        snforge_std::map_entry_address(selector!("nonces"), array![ethereum].span()),
        array![7].span(),
    );
    assert(registry.get_nonce(eth(1)) == 7, 'RESOURCE_NONCE');
}
