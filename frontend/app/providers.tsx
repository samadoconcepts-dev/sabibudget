"use client";

import type { ReactNode } from "react";
import { useEffect } from "react";
import { PrivyProvider, usePrivy } from "@privy-io/react-auth";

function PrivyLogoutBridge() {
  const { logout } = usePrivy();

  useEffect(() => {
    const handleLogout = () => {
      void logout();
    };
    window.addEventListener("sabibudget:privy-logout", handleLogout);
    return () => window.removeEventListener("sabibudget:privy-logout", handleLogout);
  }, [logout]);

  return null;
}

export default function Providers({ children }: Readonly<{ children: ReactNode }>) {
  const appId = process.env.NEXT_PUBLIC_PRIVY_APP_ID;

  // Keep the rest of SabiBudget usable in local environments before Privy is configured.
  if (!appId) return <>{children}</>;

  return (
    <PrivyProvider
      appId={appId}
      config={{
        loginMethods: ["google"],
      }}
    >
      <PrivyLogoutBridge />
      {children}
    </PrivyProvider>
  );
}
