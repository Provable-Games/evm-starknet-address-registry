// Generated from independent protocol/vectors.json; storage seeding is test-only.
use contracts::interface::{IAddressRegistryDispatcher, IAddressRegistryDispatcherTrait};
use snforge_std::cheatcodes::events::Event;
use snforge_std::cheatcodes::storage::{map_entry_address, store};
use snforge_std::{
    ContractClassTrait, DeclareResultTrait, EventSpyTrait, declare, spy_events,
    start_cheat_block_timestamp_global, start_cheat_caller_address, start_cheat_chain_id_global,
};
use starknet::{ContractAddress, SyscallResultTrait};
#[test]
fn execute_sn_main_link() {
    start_cheat_chain_id_global('SN_MAIN');
    start_cheat_block_timestamp_global(100);
    let registry: ContractAddress =
        0x0200000000000000000000000000000000000000000000000123456789abcdef
        .try_into()
        .unwrap();
    let class = declare("EthereumAddressAssociationRegistry").unwrap_syscall().contract_class();
    class.deploy_at(@array![], registry).unwrap_syscall();
    store(
        registry,
        map_entry_address(
            selector!("accounts"), array![721457446580647751014191829380889690493307935711].span(),
        ),
        array![0].span(),
    );
    store(
        registry,
        map_entry_address(
            selector!("nonces"), array![721457446580647751014191829380889690493307935711].span(),
        ),
        array![0].span(),
    );
    start_cheat_caller_address(
        registry,
        452312848583266388373324160190187140051835877600158453595190225338656852121
            .try_into()
            .unwrap(),
    );
    let mut spy = spy_events();
    starknet::syscalls::call_contract_syscall(
        registry,
        118392661602862932221173705796653290549413119731538510511556647074259381935,
        array![
            721457446580647751014191829380889690493307935711, 2000000000,
            83493446639921423168455432564885273092, 311138726974119483978727702786412582173,
            12891821250653570180518661884926903308, 3068607153260276075082238182925284589, 1,
        ]
            .span(),
    )
        .unwrap_syscall();
    let reader = IAddressRegistryDispatcher { contract_address: registry };
    let ethereum = 721457446580647751014191829380889690493307935711.try_into().unwrap();
    assert(
        reader
            .get_starknet_address(
                ethereum,
            ) == 452312848583266388373324160190187140051835877600158453595190225338656852121
            .try_into()
            .unwrap(),
        'GOLD_ACCOUNT',
    );
    assert(reader.get_nonce(ethereum) == 1, 'GOLD_NONCE');
    assert(
        spy
            .get_events()
            .events == array![
                (
                    registry,
                    Event {
                        keys: array![
                            619635115864696289403457810644560303806837434651268651562845812352796857729,
                            721457446580647751014191829380889690493307935711,
                            452312848583266388373324160190187140051835877600158453595190225338656852121,
                        ],
                        data: array![],
                    },
                ),
            ],
        'GOLD_EVENTS',
    );
}
#[test]
fn execute_sn_main_relink() {
    start_cheat_chain_id_global('SN_MAIN');
    start_cheat_block_timestamp_global(100);
    let registry: ContractAddress =
        0x0200000000000000000000000000000000000000000000000123456789abcdef
        .try_into()
        .unwrap();
    let class = declare("EthereumAddressAssociationRegistry").unwrap_syscall().contract_class();
    class.deploy_at(@array![], registry).unwrap_syscall();
    store(
        registry,
        map_entry_address(
            selector!("accounts"), array![721457446580647751014191829380889690493307935711].span(),
        ),
        array![226156424291633194186662080095093570025917938800079226639565781489028034303].span(),
    );
    store(
        registry,
        map_entry_address(
            selector!("nonces"), array![721457446580647751014191829380889690493307935711].span(),
        ),
        array![18446744073709551614].span(),
    );
    start_cheat_caller_address(
        registry,
        452312848583266388373324160190187140051835877600158453595190225338656852121
            .try_into()
            .unwrap(),
    );
    let mut spy = spy_events();
    starknet::syscalls::call_contract_syscall(
        registry,
        118392661602862932221173705796653290549413119731538510511556647074259381935,
        array![
            721457446580647751014191829380889690493307935711, 18446744073709551615,
            38657723005087998035801542368301923387, 303862967450425583263607346393163816659,
            125141868545982931700549634471175086917, 139713507424570822975214051759485411287, 0,
        ]
            .span(),
    )
        .unwrap_syscall();
    let reader = IAddressRegistryDispatcher { contract_address: registry };
    let ethereum = 721457446580647751014191829380889690493307935711.try_into().unwrap();
    assert(
        reader
            .get_starknet_address(
                ethereum,
            ) == 452312848583266388373324160190187140051835877600158453595190225338656852121
            .try_into()
            .unwrap(),
        'GOLD_ACCOUNT',
    );
    assert(reader.get_nonce(ethereum) == 18446744073709551615, 'GOLD_NONCE');
    assert(
        spy
            .get_events()
            .events == array![
                (
                    registry,
                    Event {
                        keys: array![
                            1315977284565654025537745243063234902374721242629691155940851762103858227930,
                            721457446580647751014191829380889690493307935711,
                            226156424291633194186662080095093570025917938800079226639565781489028034303,
                        ],
                        data: array![],
                    },
                ),
                (
                    registry,
                    Event {
                        keys: array![
                            619635115864696289403457810644560303806837434651268651562845812352796857729,
                            721457446580647751014191829380889690493307935711,
                            452312848583266388373324160190187140051835877600158453595190225338656852121,
                        ],
                        data: array![],
                    },
                ),
            ],
        'GOLD_EVENTS',
    );
}
#[test]
fn execute_sn_sepolia_link() {
    start_cheat_chain_id_global('SN_SEPOLIA');
    start_cheat_block_timestamp_global(100);
    let registry: ContractAddress =
        0x0200000000000000000000000000000000000000000000000123456789abcdef
        .try_into()
        .unwrap();
    let class = declare("EthereumAddressAssociationRegistry").unwrap_syscall().contract_class();
    class.deploy_at(@array![], registry).unwrap_syscall();
    store(
        registry,
        map_entry_address(
            selector!("accounts"), array![721457446580647751014191829380889690493307935711].span(),
        ),
        array![0].span(),
    );
    store(
        registry,
        map_entry_address(
            selector!("nonces"), array![721457446580647751014191829380889690493307935711].span(),
        ),
        array![0].span(),
    );
    start_cheat_caller_address(
        registry,
        452312848583266388373324160190187140051835877600158453595190225338656852121
            .try_into()
            .unwrap(),
    );
    let mut spy = spy_events();
    starknet::syscalls::call_contract_syscall(
        registry,
        118392661602862932221173705796653290549413119731538510511556647074259381935,
        array![
            721457446580647751014191829380889690493307935711, 2000000000,
            169163698926751054015453057599808457459, 34866938651233352164489753600762653478,
            193136586020874732348353184392812112408, 38235539357664557334968201289030607218, 0,
        ]
            .span(),
    )
        .unwrap_syscall();
    let reader = IAddressRegistryDispatcher { contract_address: registry };
    let ethereum = 721457446580647751014191829380889690493307935711.try_into().unwrap();
    assert(
        reader
            .get_starknet_address(
                ethereum,
            ) == 452312848583266388373324160190187140051835877600158453595190225338656852121
            .try_into()
            .unwrap(),
        'GOLD_ACCOUNT',
    );
    assert(reader.get_nonce(ethereum) == 1, 'GOLD_NONCE');
    assert(
        spy
            .get_events()
            .events == array![
                (
                    registry,
                    Event {
                        keys: array![
                            619635115864696289403457810644560303806837434651268651562845812352796857729,
                            721457446580647751014191829380889690493307935711,
                            452312848583266388373324160190187140051835877600158453595190225338656852121,
                        ],
                        data: array![],
                    },
                ),
            ],
        'GOLD_EVENTS',
    );
}
#[test]
fn execute_sn_sepolia_relink() {
    start_cheat_chain_id_global('SN_SEPOLIA');
    start_cheat_block_timestamp_global(100);
    let registry: ContractAddress =
        0x0200000000000000000000000000000000000000000000000123456789abcdef
        .try_into()
        .unwrap();
    let class = declare("EthereumAddressAssociationRegistry").unwrap_syscall().contract_class();
    class.deploy_at(@array![], registry).unwrap_syscall();
    store(
        registry,
        map_entry_address(
            selector!("accounts"), array![721457446580647751014191829380889690493307935711].span(),
        ),
        array![226156424291633194186662080095093570025917938800079226639565781489028034303].span(),
    );
    store(
        registry,
        map_entry_address(
            selector!("nonces"), array![721457446580647751014191829380889690493307935711].span(),
        ),
        array![18446744073709551614].span(),
    );
    start_cheat_caller_address(
        registry,
        452312848583266388373324160190187140051835877600158453595190225338656852121
            .try_into()
            .unwrap(),
    );
    let mut spy = spy_events();
    starknet::syscalls::call_contract_syscall(
        registry,
        118392661602862932221173705796653290549413119731538510511556647074259381935,
        array![
            721457446580647751014191829380889690493307935711, 18446744073709551615,
            103319102535923975301635714005571110007, 208660523921683846283417545076688968030,
            183561751898648555466228742333854352492, 163312172512532456279343427630566544610, 1,
        ]
            .span(),
    )
        .unwrap_syscall();
    let reader = IAddressRegistryDispatcher { contract_address: registry };
    let ethereum = 721457446580647751014191829380889690493307935711.try_into().unwrap();
    assert(
        reader
            .get_starknet_address(
                ethereum,
            ) == 452312848583266388373324160190187140051835877600158453595190225338656852121
            .try_into()
            .unwrap(),
        'GOLD_ACCOUNT',
    );
    assert(reader.get_nonce(ethereum) == 18446744073709551615, 'GOLD_NONCE');
    assert(
        spy
            .get_events()
            .events == array![
                (
                    registry,
                    Event {
                        keys: array![
                            1315977284565654025537745243063234902374721242629691155940851762103858227930,
                            721457446580647751014191829380889690493307935711,
                            226156424291633194186662080095093570025917938800079226639565781489028034303,
                        ],
                        data: array![],
                    },
                ),
                (
                    registry,
                    Event {
                        keys: array![
                            619635115864696289403457810644560303806837434651268651562845812352796857729,
                            721457446580647751014191829380889690493307935711,
                            452312848583266388373324160190187140051835877600158453595190225338656852121,
                        ],
                        data: array![],
                    },
                ),
            ],
        'GOLD_EVENTS',
    );
}
#[test]
fn execute_sn_main_unlink() {
    start_cheat_chain_id_global('SN_MAIN');
    start_cheat_block_timestamp_global(100);
    let registry: ContractAddress =
        0x0200000000000000000000000000000000000000000000000123456789abcdef
        .try_into()
        .unwrap();
    let class = declare("EthereumAddressAssociationRegistry").unwrap_syscall().contract_class();
    class.deploy_at(@array![], registry).unwrap_syscall();
    store(
        registry,
        map_entry_address(
            selector!("accounts"), array![721457446580647751014191829380889690493307935711].span(),
        ),
        array![452312848583266388373324160190187140051835877600158453595190225338656852121].span(),
    );
    store(
        registry,
        map_entry_address(
            selector!("nonces"), array![721457446580647751014191829380889690493307935711].span(),
        ),
        array![7].span(),
    );
    start_cheat_caller_address(
        registry,
        452312848583266388373324160190187140051835877600158453595190225338656852121
            .try_into()
            .unwrap(),
    );
    let mut spy = spy_events();
    starknet::syscalls::call_contract_syscall(
        registry,
        924721843728457642046450709855086375553246761384863197579636433244766369444,
        array![721457446580647751014191829380889690493307935711].span(),
    )
        .unwrap_syscall();
    let reader = IAddressRegistryDispatcher { contract_address: registry };
    let ethereum = 721457446580647751014191829380889690493307935711.try_into().unwrap();
    assert(reader.get_starknet_address(ethereum) == 0.try_into().unwrap(), 'GOLD_ACCOUNT');
    assert(reader.get_nonce(ethereum) == 7, 'GOLD_NONCE');
    assert(
        spy
            .get_events()
            .events == array![
                (
                    registry,
                    Event {
                        keys: array![
                            1315977284565654025537745243063234902374721242629691155940851762103858227930,
                            721457446580647751014191829380889690493307935711,
                            452312848583266388373324160190187140051835877600158453595190225338656852121,
                        ],
                        data: array![],
                    },
                ),
            ],
        'GOLD_EVENTS',
    );
}
#[test]
fn execute_sn_sepolia_unlink() {
    start_cheat_chain_id_global('SN_SEPOLIA');
    start_cheat_block_timestamp_global(100);
    let registry: ContractAddress =
        0x0200000000000000000000000000000000000000000000000123456789abcdef
        .try_into()
        .unwrap();
    let class = declare("EthereumAddressAssociationRegistry").unwrap_syscall().contract_class();
    class.deploy_at(@array![], registry).unwrap_syscall();
    store(
        registry,
        map_entry_address(
            selector!("accounts"), array![721457446580647751014191829380889690493307935711].span(),
        ),
        array![452312848583266388373324160190187140051835877600158453595190225338656852121].span(),
    );
    store(
        registry,
        map_entry_address(
            selector!("nonces"), array![721457446580647751014191829380889690493307935711].span(),
        ),
        array![7].span(),
    );
    start_cheat_caller_address(
        registry,
        452312848583266388373324160190187140051835877600158453595190225338656852121
            .try_into()
            .unwrap(),
    );
    let mut spy = spy_events();
    starknet::syscalls::call_contract_syscall(
        registry,
        924721843728457642046450709855086375553246761384863197579636433244766369444,
        array![721457446580647751014191829380889690493307935711].span(),
    )
        .unwrap_syscall();
    let reader = IAddressRegistryDispatcher { contract_address: registry };
    let ethereum = 721457446580647751014191829380889690493307935711.try_into().unwrap();
    assert(reader.get_starknet_address(ethereum) == 0.try_into().unwrap(), 'GOLD_ACCOUNT');
    assert(reader.get_nonce(ethereum) == 7, 'GOLD_NONCE');
    assert(
        spy
            .get_events()
            .events == array![
                (
                    registry,
                    Event {
                        keys: array![
                            1315977284565654025537745243063234902374721242629691155940851762103858227930,
                            721457446580647751014191829380889690493307935711,
                            452312848583266388373324160190187140051835877600158453595190225338656852121,
                        ],
                        data: array![],
                    },
                ),
            ],
        'GOLD_EVENTS',
    );
}
