use contracts::eip712;
use contracts::interface::{
    IAddressRegistryDispatcher, IAddressRegistryDispatcherTrait, IAddressRegistrySafeDispatcher,
    IAddressRegistrySafeDispatcherTrait,
};
use contracts::registry::EthereumAddressAssociationRegistry::INFINITY_ETH_ADDRESS;
use core::math::{u256_inv_mod, u256_mul_mod_n};
use snforge_std::{
    EventSpyTrait, map_entry_address, spy_events, start_cheat_block_timestamp,
    start_cheat_caller_address, store,
};
use starknet::eth_signature::is_eth_signature_valid;
use starknet::secp256_trait::{Secp256PointTrait, Secp256Trait, Signature};
use starknet::secp256k1::Secp256k1Point;
use starknet::{ContractAddress, EthAddress, SyscallResultTrait};
use crate::helpers::{DEADLINE, deploy, eth, link, message, sign, sign_message};

const CURVE_ORDER: u256 = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141;

/// Submits a link that must fail, then checks that nothing changed.
#[feature("safe_dispatcher")]
fn reject(
    registry: ContractAddress,
    ethereum_address: EthAddress,
    deadline: u64,
    signature: Signature,
    error: felt252,
) {
    let reader = IAddressRegistryDispatcher { contract_address: registry };
    let safe = IAddressRegistrySafeDispatcher { contract_address: registry };
    let before = (
        reader.get_starknet_address(ethereum_address), reader.get_nonce(ethereum_address),
    );
    let mut spy = spy_events();
    assert(
        safe
            .link(ethereum_address, deadline, signature)
            .unwrap_err() == array![error, 'ENTRYPOINT_FAILED'],
        'WRONG_ERROR',
    );
    assert(spy.get_events().events.is_empty(), 'NO_EVENTS');
    let after = (reader.get_starknet_address(ethereum_address), reader.get_nonce(ethereum_address));
    assert(before == after, 'NO_STATE_CHANGE');
}

#[test]
fn every_signed_value_is_bound() {
    let registry = deploy('SN_MAIN');
    let account = 111.try_into().unwrap();
    let valid = message(registry, 'SN_MAIN', 1, account);
    start_cheat_caller_address(registry, account);
    let mut changed = array![];
    let mut other = valid;
    other.registry = 333.try_into().unwrap();
    changed.append(other);
    let mut other = valid;
    other.ethereum_address = eth(2);
    changed.append(other);
    let mut other = valid;
    other.account = 222.try_into().unwrap();
    changed.append(other);
    let mut other = valid;
    other.chain = 'SN_SEPOLIA';
    changed.append(other);
    let mut other = valid;
    other.nonce = 1;
    changed.append(other);
    let mut other = valid;
    other.deadline = DEADLINE + 1;
    changed.append(other);
    for other in changed {
        reject(registry, eth(1), DEADLINE, sign_message(1, other), 'AR_BAD_SIGNATURE');
    }
    // The unchanged message is accepted, so each rejection above came from its one change.
    IAddressRegistryDispatcher { contract_address: registry }
        .link(eth(1), DEADLINE, sign_message(1, valid));
}

#[test]
fn signature_works_once_for_one_caller() {
    let registry = deploy('SN_MAIN');
    let reader = IAddressRegistryDispatcher { contract_address: registry };
    let a = 111.try_into().unwrap();
    let b = 222.try_into().unwrap();
    let signature = sign_message(1, message(registry, 'SN_MAIN', 1, a));
    start_cheat_caller_address(registry, b);
    reject(registry, eth(1), DEADLINE, signature, 'AR_BAD_SIGNATURE');
    start_cheat_caller_address(registry, a);
    reader.link(eth(1), DEADLINE, signature);
    reject(registry, eth(1), DEADLINE, signature, 'AR_BAD_SIGNATURE');
    reader.unlink(eth(1));
    reject(registry, eth(1), DEADLINE, signature, 'AR_BAD_SIGNATURE');
    link(registry, 'SN_MAIN', 1, b);
    start_cheat_caller_address(registry, a);
    reject(registry, eth(1), DEADLINE, signature, 'AR_BAD_SIGNATURE');
    assert(reader.is_associated(eth(1), b), 'REPLACEMENT_KEPT');
}

#[test]
fn a_newer_link_cancels_an_unsubmitted_signature() {
    let registry = deploy('SN_MAIN');
    let a = 111.try_into().unwrap();
    let pending = sign_message(1, message(registry, 'SN_MAIN', 1, a));
    link(registry, 'SN_MAIN', 1, 222.try_into().unwrap());
    start_cheat_caller_address(registry, a);
    reject(registry, eth(1), DEADLINE, pending, 'AR_BAD_SIGNATURE');
}

#[test]
fn unlinking_keeps_an_unsubmitted_signature() {
    let registry = deploy('SN_MAIN');
    let reader = IAddressRegistryDispatcher { contract_address: registry };
    let a = 111.try_into().unwrap();
    let b = 222.try_into().unwrap();
    link(registry, 'SN_MAIN', 1, a);
    let pending = sign_message(1, message(registry, 'SN_MAIN', 1, b));
    start_cheat_caller_address(registry, a);
    reader.unlink(eth(1));
    start_cheat_caller_address(registry, b);
    reader.link(eth(1), DEADLINE, pending);
    assert(reader.is_associated(eth(1), b) && reader.get_nonce(eth(1)) == 2, 'LINKED');
}

#[test]
fn expired_deadline() {
    let registry = deploy('SN_MAIN');
    let account = 111.try_into().unwrap();
    let signature = sign_message(1, message(registry, 'SN_MAIN', 1, account));
    start_cheat_caller_address(registry, account);
    start_cheat_block_timestamp(registry, DEADLINE + 1);
    reject(registry, eth(1), DEADLINE, signature, 'AR_EXPIRED');
    reject(registry, eth(1), 0, signature, 'AR_EXPIRED');
}

#[test]
fn invalid_signatures() {
    let registry = deploy('SN_MAIN');
    let account = 111.try_into().unwrap();
    let valid = message(registry, 'SN_MAIN', 1, account);
    let good = sign_message(1, valid);
    let Signature { r, s, y_parity } = good;
    let wrong_type = eip712::digest(eip712::domain_separator(registry), 123);
    start_cheat_caller_address(registry, account);
    for signature in array![
        sign_message(2, valid), sign(1, wrong_type), Signature { r: 0, s, y_parity },
        Signature { r, s: 0, y_parity }, Signature { r: CURVE_ORDER, s, y_parity },
        Signature { r, s: CURVE_ORDER, y_parity },
        // The other valid form of the same signature: only the low-s one is accepted.
        Signature { r, s: CURVE_ORDER - s, y_parity: !y_parity },
        Signature {
            r, s, y_parity: !y_parity,
        }, // No curve point has x = 5, so recovery itself fails.
        Signature { r: 5, s: 1, y_parity: false }, Signature { r: 5, s: 1, y_parity: true },
        Signature { r: u256 { low: r.high, high: r.low }, s, y_parity },
    ] {
        reject(registry, eth(1), DEADLINE, signature, 'AR_BAD_SIGNATURE');
    }
    // The zero address has no signer.
    reject(registry, 0.try_into().unwrap(), DEADLINE, good, 'AR_BAD_SIGNATURE');
}

#[test]
fn the_last_nonce_cannot_be_used() {
    let registry = deploy('SN_MAIN');
    let account = 111.try_into().unwrap();
    store(
        registry,
        map_entry_address(selector!("nonces"), array![eth(1).into()].span()),
        array![0xffffffffffffffff].span(),
    );
    let signature = sign_message(1, message(registry, 'SN_MAIN', 1, account));
    start_cheat_caller_address(registry, account);
    reject(registry, eth(1), DEADLINE, signature, 'u64_add Overflow');
}

#[test]
fn any_nonzero_parity_felt_is_true() {
    let registry = deploy('SN_MAIN');
    let account = 111.try_into().unwrap();
    let reader = IAddressRegistryDispatcher { contract_address: registry };
    let mut signature = sign_message(1, message(registry, 'SN_MAIN', 1, account));
    // Each link signs a new nonce, so link until a signature has a true parity.
    while !signature.y_parity {
        link(registry, 'SN_MAIN', 1, account);
        signature = sign_message(1, message(registry, 'SN_MAIN', 1, account));
    }
    start_cheat_caller_address(registry, account);
    let nonce = reader.get_nonce(eth(1));
    let mut calldata = array![eth(1).into(), DEADLINE.into()];
    let Signature { r, s, .. } = signature;
    Serde::serialize(@(r, s), ref calldata);
    let mut false_parity = calldata.clone();
    false_parity.append(0);
    assert(call_link(registry, false_parity.span()).is_err(), 'FALSE');
    calldata.append(2);
    assert(call_link(registry, calldata.span()).is_ok(), 'NONZERO');
    // The canonical encoding of the same signature is still a replay.
    reject(registry, eth(1), DEADLINE, signature, 'AR_BAD_SIGNATURE');
    assert(reader.get_nonce(eth(1)) == nonce + 1, 'ONE_LINK');
}

#[test]
fn malformed_calldata_is_rejected() {
    let registry = deploy('SN_MAIN');
    let account = 111.try_into().unwrap();
    let signature = sign_message(1, message(registry, 'SN_MAIN', 1, account));
    start_cheat_caller_address(registry, account);
    let mut canonical = array![eth(1).into(), DEADLINE.into()];
    Serde::serialize(@signature, ref canonical);
    // Out-of-range address, deadline and signature limb.
    for (position, value) in array![
        (0, 0x10000000000000000000000000000000000000000), (1, 0x10000000000000000),
        (2, 0x100000000000000000000000000000000),
    ] {
        let mut malformed = array![];
        for index in 0..canonical.len() {
            malformed.append(if index == position {
                value
            } else {
                *canonical.at(index)
            });
        }
        assert(call_link(registry, malformed.span()).is_err(), 'RANGE');
    }
    assert(call_link(registry, canonical.span().slice(0, 6)).is_err(), 'TRUNCATED');
    let mut longer = canonical.clone();
    longer.append(0);
    assert(call_link(registry, longer.span()).is_err(), 'TRAILING');
    assert(call_link(registry, canonical.span()).is_ok(), 'CANONICAL');
}
fn call_link(
    registry: ContractAddress, calldata: Span<felt252>,
) -> starknet::SyscallResult<Span<felt252>> {
    starknet::syscalls::call_contract_syscall(registry, selector!("link"), calldata)
}

/// Signs `digest` without a private key: `r = (kG).x` and `s = digest / k` recover to the point at
/// infinity.
fn keyless_signature(digest: u256, k: u256) -> Signature {
    let point = Secp256Trait::<Secp256k1Point>::get_generator_point().mul(k).unwrap_syscall();
    let (r, y) = point.get_coordinates().unwrap_syscall();
    let order: NonZero<u256> = CURVE_ORDER.try_into().unwrap();
    let s = u256_mul_mod_n(digest, u256_inv_mod(k, order).unwrap().into(), order);
    let odd = y.low % 2 == 1;
    if s > CURVE_ORDER / 2 {
        Signature { r, s: CURVE_ORDER - s, y_parity: !odd }
    } else {
        Signature { r, s, y_parity: odd }
    }
}

#[test]
fn keyless_signature_passes_core_but_cannot_link() {
    let registry = deploy('SN_MAIN');
    let account = 111.try_into().unwrap();
    let ethereum_address: EthAddress = INFINITY_ETH_ADDRESS.try_into().unwrap();
    let digest = eip712::digest(
        eip712::domain_separator(registry),
        eip712::link_hash(ethereum_address, account, eip712::network_hash('SN_MAIN'), 0, DEADLINE),
    );
    start_cheat_caller_address(registry, account);
    for k in array![1, 0x1234567, 0x89ab] {
        let signature = keyless_signature(digest, k);
        assert(
            is_eth_signature_valid(digest, signature, ethereum_address).is_ok(), 'CORE_ACCEPTS_IT',
        );
        reject(registry, ethereum_address, DEADLINE, signature, 'AR_BAD_SIGNATURE');
    }
}
