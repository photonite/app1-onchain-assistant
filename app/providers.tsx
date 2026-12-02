"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { useConnection, WagmiProvider } from "wagmi";
import { WalletProvider } from "@/components/wallet-button";
import { setWalletContext } from "@/lib/wallet-context";
import { wagmiConfig } from "@/lib/wagmi";

function WalletSync() {
  const { address, chainId, isConnected } = useConnection();
  useEffect(() => {
    setWalletContext(isConnected && address && chainId ? { address, chainId } : null);
  }, [address, chainId, isConnected]);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <Tooltip.Provider>
          <WalletProvider>
            <WalletSync />
            {children}
          </WalletProvider>
        </Tooltip.Provider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
