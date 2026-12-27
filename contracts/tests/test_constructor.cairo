use snforge_std::{ContractClassTrait, DeclareResultTrait, declare, start_cheat_chain_id_global};
use starknet::SyscallResultTrait;

#[test]
fn only_named_networks_deploy() {
    let class = declare("EthereumAddressAssociationRegistry").unwrap_syscall().contract_class();
    for chain in array!['SN_MAIN', 'SN_SEPOLIA'] {
        start_cheat_chain_id_global(chain);
        assert(class.deploy(@array![]).is_ok(), 'SUPPORTED_CHAIN');
    }
    for chain in array!['SN_GOERLI', 'LOCAL', 0] {
        start_cheat_chain_id_global(chain);
        assert(*class.deploy(@array![]).unwrap_err().at(0) == 'AR_BAD_CHAIN', 'CHAIN_ERROR');
    }
}
