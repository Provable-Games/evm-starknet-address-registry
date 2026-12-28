import {
  ZERO_ACCOUNT,
  accountAddress,
  type AccountAddress,
  type EthereumAddress,
  type Hash32,
  type RegistryReader,
} from '@provable-games/evm-starknet-address-registry';

/** Render this discriminated state; a read failure never becomes "unlinked". */
export type PreviewState =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly error: unknown }
  | { readonly status: 'unlinked' }
  | { readonly status: 'linked' }
  | {
      /** Linking this account would replace linkedAccount. */
      readonly status: 'linked-elsewhere';
      readonly linkedAccount: AccountAddress;
    };

/** Obtain blockHash from the application's concrete-block transport first. */
export async function loadAssociationPreview(
  reader: RegistryReader,
  account: AccountAddress,
  ethereum: EthereumAddress,
  blockHash: Hash32,
  render: (state: PreviewState) => void,
): Promise<void> {
  render({ status: 'loading' });
  try {
    const linkedAccount = await reader.getStarknetAddress(ethereum, blockHash);
    if (linkedAccount === ZERO_ACCOUNT) render({ status: 'unlinked' });
    else if (linkedAccount === accountAddress(account))
      render({ status: 'linked' });
    else render({ status: 'linked-elsewhere', linkedAccount });
  } catch (error) {
    render({ status: 'error', error });
  }
}
