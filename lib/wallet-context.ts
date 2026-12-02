// The user's connected wallet, mirrored out of React so the chat transport
// (which lives outside components) can attach it to every request.
export type WalletContext = { address: string; chainId: number } | null;

let current: WalletContext = null;

export const getWalletContext = (): WalletContext => current;
export const setWalletContext = (wallet: WalletContext) => {
  current = wallet;
};
