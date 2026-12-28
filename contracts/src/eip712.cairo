//! EIP-712 encoding of the link message; digests use conventional big-endian numeric form.
use core::integer::u128_byte_reverse;
use core::keccak::{compute_keccak_byte_array, keccak_u256s_be_inputs};
use starknet::{ContractAddress, EthAddress};

// The fixed strings are hashed here once, because hashing them in every call costs about 15% of a
// link. Each value is the `keccak256` of the quoted text.
/// "EIP712Domain(string name,string version,bytes32 salt)"
const DOMAIN_TYPE_HASH: u256 = 0x599a80fcaa47b95e2323ab4d34d34e0cc9feda4b843edafcc30c7bdf60ea15bf;
/// "Starknet Address Registry"
const NAME_HASH: u256 = 0x4d1c067d785024f9f74027598fe8c877b99d68644eb00244105002d764bdda5c;
/// "1"
const VERSION_HASH: u256 = 0xc89efdaa54c0f20c7adf612882df0950f5a951637e0307cdcb4c672f298b8bc6;
/// "LinkStarknetAccount(address ethereumAddress,bytes32 starknetAccount,string network,uint256
/// nonce,uint256 deadline)", on one line with single spaces.
const LINK_TYPE_HASH: u256 = 0x1e11ca60ece9656ca26b9030c6d9bf1fe6e1512d8055f0f239293d8525e8c793;
/// "Starknet mainnet"
const MAINNET_HASH: u256 = 0xa394f424e19b96f7299195704614f64a872b7fafacbee076cf782041708b0138;
/// "Starknet Sepolia"
const SEPOLIA_HASH: u256 = 0x980095459181d16ee4777a577dc900aa1ac8a44f13948528b95697536123f1f3;

fn conventional(raw: u256) -> u256 {
    u256 { low: u128_byte_reverse(raw.high), high: u128_byte_reverse(raw.low) }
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
/// The hash of the network name shown in the message. Other chains are unsupported.
pub fn network_hash(chain: felt252) -> u256 {
    if chain == 'SN_MAIN' {
        MAINNET_HASH
    } else {
        assert(chain == 'SN_SEPOLIA', 'AR_BAD_CHAIN');
        SEPOLIA_HASH
    }
}
/// `verifyingContract` holds only 20 bytes, so the full registry address is the salt.
pub fn domain_separator(registry: ContractAddress) -> u256 {
    hash_words(array![DOMAIN_TYPE_HASH, NAME_HASH, VERSION_HASH, account_word(registry)].span())
}
pub fn link_hash(
    ethereum_address: EthAddress,
    starknet_account: ContractAddress,
    network_hash: u256,
    nonce: u64,
    deadline: u64,
) -> u256 {
    hash_words(
        array![
            LINK_TYPE_HASH, ethereum_word(ethereum_address), account_word(starknet_account),
            network_hash, nonce.into(), deadline.into(),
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
    conventional(compute_keccak_byte_array(@bytes))
}
