//! Immutable registry linking each Ethereum address to at most one Starknet account.
#[starknet::contract]
pub mod EthereumAddressAssociationRegistry {
    use core::num::traits::Zero;
    use starknet::eth_signature::is_eth_signature_valid;
    use starknet::secp256_trait::Signature;
    use starknet::storage::{Map, StorageMapReadAccess, StorageMapWriteAccess};
    use starknet::{
        ContractAddress, EthAddress, get_block_timestamp, get_caller_address, get_contract_address,
        get_tx_info,
    };
    use crate::eip712;

    /// The last 20 bytes of `keccak256` of 64 zero bytes. Core derives this address for a signature
    /// that recovers to the point at infinity, and anyone can make one for any digest without a
    /// key, so no signature can speak for it.
    pub const INFINITY_ETH_ADDRESS: felt252 = 0x3f17f1962b36e491b30a40b2405849e597ba5fb5;

    #[storage]
    struct Storage {
        accounts: Map<EthAddress, ContractAddress>,
        nonces: Map<EthAddress, u64>,
    }

    #[event]
    #[derive(Drop, starknet::Event)]
    pub enum Event {
        Linked: Linked,
        Unlinked: Unlinked,
    }

    #[derive(Drop, starknet::Event)]
    pub struct Linked {
        #[key]
        pub ethereum_address: EthAddress,
        #[key]
        pub starknet_address: ContractAddress,
    }

    #[derive(Drop, starknet::Event)]
    pub struct Unlinked {
        #[key]
        pub ethereum_address: EthAddress,
        #[key]
        pub starknet_address: ContractAddress,
    }

    #[constructor]
    fn constructor(ref self: ContractState) {
        // Rejects chains that have no network name to sign.
        let _ = eip712::network_hash(get_tx_info().chain_id);
    }

    #[abi(embed_v0)]
    impl AddressRegistry of crate::interface::IAddressRegistry<ContractState> {
        fn link(
            ref self: ContractState,
            ethereum_address: EthAddress,
            deadline: u64,
            signature: Signature,
        ) {
            assert(get_block_timestamp() <= deadline, 'AR_EXPIRED');
            // The caller and the stored nonce are signed, so a signature works once, for one
            // account.
            let caller = get_caller_address();
            let nonce = self.nonces.read(ethereum_address);
            let digest = eip712::digest(
                eip712::domain_separator(get_contract_address()),
                eip712::link_hash(
                    ethereum_address,
                    caller,
                    eip712::network_hash(get_tx_info().chain_id),
                    nonce,
                    deadline,
                ),
            );
            let signer: felt252 = ethereum_address.into();
            assert(signer != INFINITY_ETH_ADDRESS, 'AR_BAD_SIGNATURE');
            assert(
                is_eth_signature_valid(digest, signature, ethereum_address).is_ok(),
                'AR_BAD_SIGNATURE',
            );
            let previous = self.accounts.read(ethereum_address);
            self.nonces.write(ethereum_address, nonce + 1);
            self.accounts.write(ethereum_address, caller);
            if previous.is_non_zero() {
                self.emit(Unlinked { ethereum_address, starknet_address: previous });
            }
            self.emit(Linked { ethereum_address, starknet_address: caller });
        }
        fn unlink(ref self: ContractState, ethereum_address: EthAddress) {
            let caller = get_caller_address();
            assert(self.is_associated(ethereum_address, caller), 'AR_NOT_LINKED');
            self.accounts.write(ethereum_address, Zero::zero());
            self.emit(Unlinked { ethereum_address, starknet_address: caller });
        }
        fn get_starknet_address(
            self: @ContractState, ethereum_address: EthAddress,
        ) -> ContractAddress {
            self.accounts.read(ethereum_address)
        }
        fn is_associated(
            self: @ContractState, ethereum_address: EthAddress, starknet_address: ContractAddress,
        ) -> bool {
            // An unlinked address reads as zero, which must never count as a link.
            starknet_address.is_non_zero()
                && self.accounts.read(ethereum_address) == starknet_address
        }
        fn get_nonce(self: @ContractState, ethereum_address: EthAddress) -> u64 {
            self.nonces.read(ethereum_address)
        }
    }
}
