"""Behavior regressions for the independent oracle's cross-artifact checks."""
import copy
import importlib.util
import json
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("oracle", Path(__file__).with_name("generate.py"))
oracle = importlib.util.module_from_spec(spec)
spec.loader.exec_module(oracle)


class OracleTests(unittest.TestCase):
    def setUp(self):
        self.abi = json.loads((oracle.ROOT / "protocol/abi.json").read_text())
        self.vector = oracle.fixture("SN_MAIN", True)

    def test_maintained_encoding_recovery_and_compiler_calldata_agree(self):
        oracle.check_abi_agreement(self.abi, [self.vector])

    def test_normative_schema_document_catches_generator_drift(self):
        contents = (oracle.ROOT / "protocol/spec.md").read_text()
        oracle.check_schema_document(contents)
        for original in [oracle.DOMAIN, oracle.LINK, "SN_MAIN: Starknet mainnet",
                         f"name: {oracle.DOMAIN_NAME}"]:
            with self.subTest(original=original), self.assertRaisesRegex(ValueError, "protocol/spec.md"):
                oracle.check_schema_document(contents.replace(original, original + " changed", 1))

    def test_reordered_inputs_and_signature_members_fail_agreement(self):
        abi = copy.deepcopy(self.abi)
        interface = next(item for item in abi if item.get("name") == "contracts::interface::IAddressRegistry")
        link = next(item for item in interface["items"] if item["name"] == "link")
        link["inputs"][0], link["inputs"][1] = link["inputs"][1], link["inputs"][0]
        with self.assertRaisesRegex(ValueError, "input names/order"):
            oracle.check_abi_agreement(abi, [self.vector])
        abi = copy.deepcopy(self.abi)
        signature = next(item for item in abi if item.get("name", "").endswith("::Signature"))
        signature["members"][0], signature["members"][1] = signature["members"][1], signature["members"][0]
        with self.assertRaisesRegex(ValueError, "serialization differs"):
            oracle.check_abi_agreement(abi, [self.vector])

    def test_wrong_limb_order_fails_agreement(self):
        vector = copy.deepcopy(self.vector)
        vector["calldata"][2:4] = reversed(vector["calldata"][2:4])
        with self.assertRaisesRegex(ValueError, "serialization differs"):
            oracle.check_abi_agreement(self.abi, [vector])

    def test_changed_domain_or_message_changes_digest(self):
        original = self.vector["typed_data"]
        for section, field, value in [("domain", "version", "2"), ("domain", "salt", "0x" + "00" * 32),
                                      ("message", "network", "Starknet Sepolia"), ("message", "nonce", "1"),
                                      ("message", "starknetAccount", "0x" + "01" * 32),
                                      ("message", "deadline", "1")]:
            modified = copy.deepcopy(original)
            modified[section][field] = value
            encoded = oracle.encode_typed_data(full_message=modified)
            digest = oracle.k(b"\x19" + encoded.version + encoded.header + encoded.body)
            self.assertNotEqual(oracle.hx(digest), self.vector["hashes"]["digest"])
            signature = oracle.KEYS.Signature(bytes.fromhex(self.vector["signature"]["v_0_1"][2:]), backend=oracle.KEYS.backend)
            self.assertNotEqual(oracle.KEYS.ecdsa_recover(digest, signature).to_checksum_address(),
                                self.vector["signature"]["recovered_address"])

    def test_unlink_inputs_and_calldata_cannot_drift(self):
        vector = oracle.unlink_fixture("SN_MAIN")
        oracle.check_abi_agreement(self.abi, [vector])
        for change, value in [("name", "wrong"), ("arity", None), ("type", "core::felt252"), ("type", "core::bool")]:
            abi = copy.deepcopy(self.abi)
            interface = next(entry for entry in abi if entry.get("name") == "contracts::interface::IAddressRegistry")
            method = next(item for item in interface["items"] if item["name"] == "unlink")
            if change == "arity":
                method["inputs"].append(copy.deepcopy(method["inputs"][0]))
            else:
                method["inputs"][0][change] = value
            with self.subTest(change=change, value=value), self.assertRaises(ValueError):
                oracle.check_abi_agreement(abi, [vector])
        vector["calldata"] = ["0"]
        with self.assertRaisesRegex(ValueError, "serialization differs"):
            oracle.check_abi_agreement(self.abi, [vector])


if __name__ == "__main__":
    unittest.main()
