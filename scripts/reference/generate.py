#!/usr/bin/env python3
"""Independent test oracle: maintained EIP-712 encoder, native recovery, PyCryptodome Keccak.

No production SDK/Cairo hashing or serialization implementation is imported.
All signing keys and addresses below are synthetic public test fixtures, never deployments.
"""
import argparse
import hashlib
import importlib.metadata
import json
from pathlib import Path
import re
import sys

from Crypto.Hash import keccak
from eth_account.messages import encode_typed_data
from eth_keys import KeyAPI
from eth_keys.backends import NativeECCBackend

ROOT = Path(__file__).resolve().parents[2]
DOMAIN = "EIP712Domain(string name,string version,bytes32 salt)"
DOMAIN_NAME = "Starknet Address Registry"
DOMAIN_VERSION = "1"
PRIMARY = "LinkStarknetAccount"
LINK = "LinkStarknetAccount(address ethereumAddress,bytes32 starknetAccount,string network,uint256 nonce,uint256 deadline)"
CHAINS = {"SN_MAIN": "Starknet mainnet", "SN_SEPOLIA": "Starknet Sepolia"}
REGISTRY = (1 << 249) + 0x123456789ABCDEF
ACCOUNT = (1 << 248) + 0x112233445566778899
PREVIOUS = (1 << 247) + 0xAABBCCDDEEFF
CURVE_N = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141
KEYS = KeyAPI(NativeECCBackend())


def check_schema_document(contents):
    """Tie the independent generator to the reviewed human-readable protocol."""
    lines = [DOMAIN, f"name: {DOMAIN_NAME}", f"version: {DOMAIN_VERSION}", LINK]
    lines += [f"{chain}: {network}" for chain, network in CHAINS.items()]
    if any(len(re.findall(rf"(?m)^{re.escape(line)}$", contents)) != 1 for line in lines):
        raise ValueError("Reference type or value differs from protocol/spec.md")


def k(data):
    return keccak.new(digest_bits=256, data=data).digest()


def hx(data):
    return "0x" + data.hex()


def word(value):
    return value.to_bytes(32, "big")


def fields(type_string):
    return [{"name": name, "type": kind} for kind, name in
            (part.split(" ") for part in type_string.split("(")[1][:-1].split(","))]


def limbs(value):
    return [str(value & ((1 << 128) - 1)), str(value >> 128)]


def selector(name):
    return str(int.from_bytes(k(name.encode()), "big") & ((1 << 250) - 1))


def struct_hash(type_string, message):
    result = k(type_string.encode())
    for item in fields(type_string):
        value = message[item["name"]]
        kind = item["type"]
        result += (k(value.encode()) if kind == "string" else bytes.fromhex(value[2:])
                   if kind == "bytes32" else word(int(value, 16)) if kind == "address" else word(int(value)))
    return k(result)


def event(name, ethereum, account):
    return {"name": name, "keys": [selector(name), str(ethereum), str(account)], "data": []}


def fixture(chain, relink):
    """A first link uses the zero nonce; a replacement uses the largest usable nonce and deadline."""
    previous = PREVIOUS if relink else 0
    nonce = (1 << 64) - 2 if relink else 0
    deadline = (1 << 64) - 1 if relink else 2_000_000_000
    # Public scalar 1 is an intentionally unsafe test key; never fund any fixture address.
    private = KEYS.PrivateKey(word(1), backend=KEYS.backend)
    ethereum = private.public_key.to_checksum_address()
    domain = {"name": DOMAIN_NAME, "version": DOMAIN_VERSION, "salt": hx(word(REGISTRY))}
    message = {"ethereumAddress": ethereum, "starknetAccount": hx(word(ACCOUNT)), "network": CHAINS[chain],
               "nonce": str(nonce), "deadline": str(deadline)}
    typed = {"types": {"EIP712Domain": fields(DOMAIN), PRIMARY: fields(LINK)},
             "primaryType": PRIMARY, "domain": domain, "message": message}
    encoded = encode_typed_data(full_message=typed)
    assert encoded.header == struct_hash(DOMAIN, domain)
    assert encoded.body == struct_hash(LINK, message)
    digest = k(b"\x19" + encoded.version + encoded.header + encoded.body)
    signature = KEYS.ecdsa_sign(digest, private)
    assert 1 <= signature.r < CURVE_N and 1 <= signature.s <= CURVE_N // 2
    recovered = KEYS.ecdsa_recover(digest, signature).to_checksum_address()
    assert recovered == ethereum
    ethereum_felt = int(ethereum, 16)
    conventional = word(signature.r) + word(signature.s)
    compact = word(signature.r) + word(signature.s | (signature.v << 255))
    return {"id": f"{chain.lower()}-{'relink' if relink else 'link'}",
            "fixture_only": True, "test_key_scalar": "1 (PUBLIC TEST ONLY; NEVER FUND)",
            "account_chain": chain, "typed_data": typed,
            "hashes": {"domain_separator": hx(encoded.header), "struct_hash": hx(encoded.body), "digest": hx(digest)},
            "signature": {"r": str(signature.r), "s": str(signature.s), "y_parity": signature.v,
                          "v_0_1": hx(conventional + bytes([signature.v])), "v_27_28": hx(conventional + bytes([signature.v + 27])),
                          "erc2098": hx(compact), "recovered_address": recovered},
            "entrypoint": "link", "selector": selector("link"), "caller": str(ACCOUNT),
            "calldata": [str(ethereum_felt), str(deadline), *limbs(signature.r), *limbs(signature.s), str(signature.v)],
            "expected": {"account_before": str(previous), "account_after": str(ACCOUNT),
                         "nonce_before": str(nonce), "nonce_after": str(nonce + 1),
                         "events": ([event("Unlinked", ethereum_felt, previous)] if relink else [])
                         + [event("Linked", ethereum_felt, ACCOUNT)]}}


def fixture_address():
    return int(KEYS.PrivateKey(word(1), backend=KEYS.backend).public_key.to_address(), 16)


def unlink_fixture(chain):
    ethereum = fixture_address()
    return {"fixture_only": True, "id": f"{chain.lower()}-unlink", "account_chain": chain,
            "entrypoint": "unlink", "selector": selector("unlink"), "caller": str(ACCOUNT), "calldata": [str(ethereum)],
            "expected": {"account_before": str(ACCOUNT), "account_after": "0", "nonce_before": "7", "nonce_after": "7",
                         "events": [event("Unlinked", ethereum, ACCOUNT)]}}


def serialize_abi(abi, type_name, value):
    if type_name == "core::integer::u256":
        return limbs(value)
    if type_name in {"core::integer::u64", "core::starknet::eth_address::EthAddress", "core::bool"}:
        return [str(int(value))]
    entries = [entry for entry in abi if entry.get("name") == type_name and entry["type"] == "struct"]
    if len(entries) != 1 or set(value) != {member["name"] for member in entries[0]["members"]}:
        raise ValueError(f"Reference values differ from compiler ABI struct: {type_name}")
    return [felt for member in entries[0]["members"] for felt in serialize_abi(abi, member["type"], value[member["name"]])]


def check_abi_agreement(abi, vectors):
    interface = next(entry for entry in abi if entry.get("name") == "contracts::interface::IAddressRegistry")
    methods = {method["name"]: method for method in interface["items"]}
    if set(methods) != {"link", "unlink", "get_starknet_address", "is_associated", "get_nonce"}:
        raise ValueError("Public method inventory differs from the approved agreement")
    if next(entry for entry in abi if entry["type"] == "constructor")["inputs"]:
        raise ValueError("The approved constructor takes no arguments")
    prefix = "contracts::registry::EthereumAddressAssociationRegistry::"
    layout = [("ethereum_address", "core::starknet::eth_address::EthAddress", "key"),
              ("starknet_address", "core::starknet::contract_address::ContractAddress", "key")]
    for name in ["Linked", "Unlinked"]:
        entry = next(entry for entry in abi if entry.get("name") == prefix + name)
        if [(item["name"], item["type"], item["kind"]) for item in entry["members"]] != layout:
            raise ValueError("Compiler event key/data layout differs from independent fixtures")
    root_event = next(entry for entry in abi if entry.get("name") == prefix + "Event")
    if root_event["variants"] != [{"name": name, "type": prefix + name, "kind": "nested"} for name in ["Linked", "Unlinked"]]:
        raise ValueError("Compiler Event namespace or variant nesting differs from freeze")
    for vector in vectors:
        values = {"ethereum_address": fixture_address()}
        if vector["entrypoint"] == "link":
            message, signature = vector["typed_data"]["message"], vector["signature"]
            values = {"ethereum_address": int(message["ethereumAddress"], 16), "deadline": int(message["deadline"]),
                      "signature": {"r": int(signature["r"]), "s": int(signature["s"]), "y_parity": signature["y_parity"]}}
        inputs = methods[vector["entrypoint"]]["inputs"]
        if [item["name"] for item in inputs] != list(values):
            raise ValueError("Entrypoint input names/order drift")
        if inputs[0]["type"] != "core::starknet::eth_address::EthAddress":
            raise ValueError("Entrypoint address type drift")
        if [felt for item in inputs for felt in serialize_abi(abi, item["type"], values[item["name"]])] != vector["calldata"]:
            raise ValueError("Compiler ABI serialization differs from independent calldata")


def generate():
    vectors = [fixture(chain, relink) for chain in CHAINS for relink in [False, True]]
    unlinks = [unlink_fixture(chain) for chain in CHAINS]
    abi = json.loads((ROOT / "protocol/abi.json").read_text())
    check_abi_agreement(abi, vectors + unlinks)
    selectors = {item["name"]: selector(item["name"]) for entry in abi for item in
                 (entry.get("items", []) if entry["type"] == "interface" else [entry]) if item["type"] in {"function", "constructor"}}
    return {"schema_version": 2,
            "fixture_warning": "Synthetic fixtures only. No real deployment or funded wallet. Public scalar 1 must never hold assets.",
            "domain_type": DOMAIN, "link_type": LINK, "networks": CHAINS,
            "type_hashes": {"EIP712Domain": hx(k(DOMAIN.encode())), PRIMARY: hx(k(LINK.encode()))},
            "selectors": selectors, "vectors": vectors, "unsigned_vectors": unlinks}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    lock_path = ROOT / "scripts/reference/wheels.lock.json"
    lock = json.loads(lock_path.read_text())
    if sys.version_info[:3] != tuple(map(int, lock["python"].split("."))) or sys.prefix == sys.base_prefix:
        raise ValueError("Run with the pinned private reference venv")
    for name, package in {"pip": lock["pip"], **lock["packages"]}.items():
        if importlib.metadata.version(name) != package["version"]:
            raise ValueError(f"Reference package drift: {name}")
    check_schema_document((ROOT / "protocol/spec.md").read_text())
    result = generate()
    contents = (json.dumps(result, indent=2) + "\n").encode()
    provenance = {"schema_version": 1, "python": lock["python"], "packages": {name: value["version"] for name, value in lock["packages"].items()},
                  "pip": lock["pip"]["version"], "backend": "eth_keys.backends.NativeECCBackend (explicit)",
                  "keccak": "Crypto.Hash.keccak (PyCryptodome)", "encoder": "eth_account.messages.encode_typed_data",
                  "cross_check": "independent reference struct-word encoding equals maintained encoder domain and message hashes",
                  "lock_sha256": hashlib.sha256(lock_path.read_bytes()).hexdigest(),
                  "generator_sha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
                  "vectors_sha256": hashlib.sha256(contents).hexdigest()}
    for name, value in {"vectors.json": contents, "vectors.provenance.json": (json.dumps(provenance, indent=2) + "\n").encode()}.items():
        path = ROOT / "protocol" / name
        if args.write:
            path.write_bytes(value)
        elif not path.is_file() or path.read_bytes() != value:
            raise ValueError(f"Independent reference artifact drift: {name}")
    print(f"Verified {len(result['vectors'])} independent fixtures with native recovery")


if __name__ == "__main__":
    main()
