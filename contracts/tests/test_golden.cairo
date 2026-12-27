// Generated inputs from frozen independent protocol/vectors.json; expected hashes are not
// recomputed.
use contracts::eip712;
#[test]
fn golden_0() {
    let network = eip712::network('SN_MAIN');
    assert(network == "Starknet mainnet", 'NETWORK');
    let domain = eip712::domain_separator(
        0x0200000000000000000000000000000000000000000000000123456789abcdef.try_into().unwrap(),
    );
    assert(domain == 0xfc77c0f8c08849ee3caad952f46a7efef060faaa4f3582ffb3a8c3b42eacdea8, 'DOMAIN');
    let message = eip712::link_hash(
        0x7E5F4552091A69125d5DfCb7b8C2659029395Bdf.try_into().unwrap(),
        0x0100000000000000000000000000000000000000000000112233445566778899.try_into().unwrap(),
        @network,
        0,
        2000000000,
    );
    assert(message == 0xc8c51c617026d59e7d2f98a04608d375d97fc0baf548ddb530155c8374bc4e6a, 'STRUCT');
    assert(
        eip712::digest(
            domain, message,
        ) == 0xed3847d5a652b8ab148fc45e2f7161185c3c8c583f745e79cc8972d37cce8b3c,
        'DIGEST',
    );
}
#[test]
fn golden_1() {
    let network = eip712::network('SN_MAIN');
    assert(network == "Starknet mainnet", 'NETWORK');
    let domain = eip712::domain_separator(
        0x0200000000000000000000000000000000000000000000000123456789abcdef.try_into().unwrap(),
    );
    assert(domain == 0xfc77c0f8c08849ee3caad952f46a7efef060faaa4f3582ffb3a8c3b42eacdea8, 'DOMAIN');
    let message = eip712::link_hash(
        0x7E5F4552091A69125d5DfCb7b8C2659029395Bdf.try_into().unwrap(),
        0x0100000000000000000000000000000000000000000000112233445566778899.try_into().unwrap(),
        @network,
        18446744073709551614,
        18446744073709551615,
    );
    assert(message == 0xc382ade8294cab74b445f38de7b73953a101d4f77fa89bf9062dcf09a3924fd6, 'STRUCT');
    assert(
        eip712::digest(
            domain, message,
        ) == 0xae0e86d26b3af4bc8b98bfaf55675871fc384a7d01d9fced90d8de73f61475e8,
        'DIGEST',
    );
}
#[test]
fn golden_2() {
    let network = eip712::network('SN_SEPOLIA');
    assert(network == "Starknet Sepolia", 'NETWORK');
    let domain = eip712::domain_separator(
        0x0200000000000000000000000000000000000000000000000123456789abcdef.try_into().unwrap(),
    );
    assert(domain == 0xfc77c0f8c08849ee3caad952f46a7efef060faaa4f3582ffb3a8c3b42eacdea8, 'DOMAIN');
    let message = eip712::link_hash(
        0x7E5F4552091A69125d5DfCb7b8C2659029395Bdf.try_into().unwrap(),
        0x0100000000000000000000000000000000000000000000112233445566778899.try_into().unwrap(),
        @network,
        0,
        2000000000,
    );
    assert(message == 0x807ece394de1613267756392b98150d3e5a2d8154a3f8cf2cc1fbd8d77e3d058, 'STRUCT');
    assert(
        eip712::digest(
            domain, message,
        ) == 0xeb55ce2597471e26bcd90b3bb1ad68ca2baf3c81f42423fb8a7a03711f84df5a,
        'DIGEST',
    );
}
#[test]
fn golden_3() {
    let network = eip712::network('SN_SEPOLIA');
    assert(network == "Starknet Sepolia", 'NETWORK');
    let domain = eip712::domain_separator(
        0x0200000000000000000000000000000000000000000000000123456789abcdef.try_into().unwrap(),
    );
    assert(domain == 0xfc77c0f8c08849ee3caad952f46a7efef060faaa4f3582ffb3a8c3b42eacdea8, 'DOMAIN');
    let message = eip712::link_hash(
        0x7E5F4552091A69125d5DfCb7b8C2659029395Bdf.try_into().unwrap(),
        0x0100000000000000000000000000000000000000000000112233445566778899.try_into().unwrap(),
        @network,
        18446744073709551614,
        18446744073709551615,
    );
    assert(message == 0x4457b600fdf33f502d799de5889b2d0073289b72f14c24f471c88912f1082b52, 'STRUCT');
    assert(
        eip712::digest(
            domain, message,
        ) == 0x892608a09671552f476872a4a2e0998f450a6c079b8cb9b623d22b6f89fa4051,
        'DIGEST',
    );
}
