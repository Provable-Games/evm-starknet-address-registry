//! Public registry interface.
use starknet::secp256_trait::Signature;
use starknet::{ContractAddress, EthAddress};

#[starknet::interface]
pub trait IAddressRegistry<TContractState> {
    /// Links `ethereum_address` to the caller, replacing any earlier link.
    fn link(
        ref self: TContractState, ethereum_address: EthAddress, deadline: u64, signature: Signature,
    );
    /// Removes a link. Only the linked account can call it.
    fn unlink(ref self: TContractState, ethereum_address: EthAddress);
    fn get_starknet_address(self: @TContractState, ethereum_address: EthAddress) -> ContractAddress;
    fn is_associated(
        self: @TContractState, ethereum_address: EthAddress, starknet_address: ContractAddress,
    ) -> bool;
    /// The nonce the next link message for `ethereum_address` must sign.
    fn get_nonce(self: @TContractState, ethereum_address: EthAddress) -> u64;
}
