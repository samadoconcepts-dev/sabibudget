"use client";

import dynamic from "next/dynamic";

// The existing SabiBudget screen initializes browser storage and URL state.
// Keep it client-rendered so the Next.js migration does not change that behaviour.
const SabiBudgetApp = dynamic(() => import("../src/App"), {
  ssr: false,
  loading: () => (
    <main className="shell" style={{ minHeight: "100vh", display: "grid", placeItems: "center", color: "#F0F4E8" }}>
      <p>Loading SabiBudget…</p>
    </main>
  ),
});

export default function Page() {
  return <SabiBudgetApp />;
}
