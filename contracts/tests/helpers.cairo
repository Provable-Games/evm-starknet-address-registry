use contracts::eip712;
use contracts::interface::{IAddressRegistryDispatcher, IAddressRegistryDispatcherTrait};
use snforge_std::signature::secp256k1_curve::{
    Secp256k1CurveKeyPair, Secp256k1CurveKeyPairImpl, Secp256k1CurveSignerImpl,
};
use snforge_std::signature::{KeyPairTrait, SignerTrait};
use snforge_std::{
    ContractClassTrait, DeclareResultTrait, declare, start_cheat_block_timestamp_global,
    start_cheat_caller_address, start_cheat_chain_id_global,
};
use starknet::eth_signature::{is_eth_signature_valid, public_key_point_to_eth_address};
use starknet::secp256_trait::Signature;
use starknet::{ContractAddress, EthAddress, SyscallResultTrait};

pub const DEADLINE: u64 = 1000;

pub fn deploy(chain: felt252) -> ContractAddress {
    start_cheat_chain_id_global(chain);
    start_cheat_block_timestamp_global(100);
    let class = declare("EthereumAddressAssociationRegistry").unwrap_syscall().contract_class();
    let (address, _) = class.deploy(@array![]).unwrap_syscall();
    address
}
pub fn eth(key: u256) -> EthAddress {
    let pair: Secp256k1CurveKeyPair = KeyPairTrait::from_secret_key(key);
    public_key_point_to_eth_address(pair.public_key)
}
pub fn sign(key: u256, digest: u256) -> Signature {
    let pair: Secp256k1CurveKeyPair = KeyPairTrait::from_secret_key(key);
    let address = public_key_point_to_eth_address(pair.public_key);
    let (r, s) = pair.sign(digest).unwrap();
    let y_parity = !is_eth_signature_valid(digest, Signature { r, s, y_parity: false }, address)
        .is_ok();
    let signature = Signature { r, s, y_parity };
    assert(is_eth_signature_valid(digest, signature, address).is_ok(), 'TEST_SIGNER');
    signature
}
/// Every value the wallet signs, so a test can change one at a time.
#[derive(Copy, Drop)]
pub struct Message {
    pub registry: ContractAddress,
    pub ethereum_address: EthAddress,
    pub account: ContractAddress,
    pub chain: felt252,
    pub nonce: u64,
    pub deadline: u64,
}
pub fn message(
    registry: ContractAddress, chain: felt252, key: u256, account: ContractAddress,
) -> Message {
    let ethereum_address = eth(key);
    let nonce = IAddressRegistryDispatcher { contract_address: registry }
        .get_nonce(ethereum_address);
    Message { registry, ethereum_address, account, chain, nonce, deadline: DEADLINE }
}
pub fn sign_message(key: u256, message: Message) -> Signature {
    let hash = eip712::link_hash(
        message.ethereum_address,
        message.account,
        eip712::network_hash(message.chain),
        message.nonce,
        message.deadline,
    );
    sign(key, eip712::digest(eip712::domain_separator(message.registry), hash))
}
pub fn link(registry: ContractAddress, chain: felt252, key: u256, account: ContractAddress) {
    let signature = sign_message(key, message(registry, chain, key, account));
    start_cheat_caller_address(registry, account);
    IAddressRegistryDispatcher { contract_address: registry }.link(eth(key), DEADLINE, signature);
}
