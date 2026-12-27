//! EIP-712 encoding of the link message; digests use conventional big-endian numeric form.
use core::integer::u128_byte_reverse;
use core::keccak::{compute_keccak_byte_array, keccak_u256s_be_inputs};
use starknet::{ContractAddress, EthAddress};

fn conventional(raw: u256) -> u256 {
    u256 { low: u128_byte_reverse(raw.high), high: u128_byte_reverse(raw.low) }
}
fn hash_text(text: @ByteArray) -> u256 {
    conventional(compute_keccak_byte_array(text))
}
fn hash_words(words: Span<u256>) -> u256 {
    conventional(keccak_u256s_be_inputs(words))
}
fn account_word(address: ContractAddress) -> u256 {
    let value: felt252 = address.into();
    value.into()
}
fn ethereum_word(address: EthAddress) -> u256 {
    let value: felt252 = address.into();
    value.into()
}
/// The network name shown in the message. Other chains are unsupported.
pub fn network(chain: felt252) -> ByteArray {
    if chain == 'SN_MAIN' {
        "Starknet mainnet"
    } else {
        assert(chain == 'SN_SEPOLIA', 'AR_BAD_CHAIN');
        "Starknet Sepolia"
    }
}
/// `verifyingContract` holds only 20 bytes, so the full registry address is the salt.
pub fn domain_separator(registry: ContractAddress) -> u256 {
    hash_words(
        array![
            hash_text(@"EIP712Domain(string name,string version,bytes32 salt)"),
            hash_text(@"Starknet Address Registry"), hash_text(@"1"), account_word(registry),
        ]
            .span(),
    )
}
pub fn link_hash(
    ethereum_address: EthAddress,
    starknet_account: ContractAddress,
    network: @ByteArray,
    nonce: u64,
    deadline: u64,
) -> u256 {
    hash_words(
        array![
            hash_text(
                @"LinkStarknetAccount(address ethereumAddress,bytes32 starknetAccount,string network,uint256 nonce,uint256 deadline)",
            ),
            ethereum_word(ethereum_address), account_word(starknet_account), hash_text(network),
            nonce.into(), deadline.into(),
        ]
            .span(),
    )
}
pub fn digest(domain: u256, message: u256) -> u256 {
    let mut bytes: ByteArray = "\x19\x01";
    for word in [domain, message].span() {
        bytes.append_word((*word.high).into(), 16);
        bytes.append_word((*word.low).into(), 16);
    }
    hash_text(@bytes)
}
