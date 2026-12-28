# Deployment records

These records describe the previous registry version, with its own interface, signed
message, and class. The current source does not rebuild that class, and the current SDK
does not support it, even where a shared read happens to work. Use SDK 1.0.0. No deployment of the current version is recorded.

The [Mainnet registry](https://voyager.online/contract/0x00c865a977617dc70027c0a7b455ed5a34d1ad615267d8bf5359747a56b31337)
uses the `Loot Survivor` label and an address ending in `1337`. `mainnet.json`
records its transaction and constructor readback. The
[verified class](https://voyager.online/class/0x0125d11441d1e4971f3e327474fcd6878ca80c9941017cbacd643383ee227156)
has separate declaration evidence in `mainnet-class.json`.

[Sepolia registry deployment](sepolia.json) records the testnet instance
separately.
