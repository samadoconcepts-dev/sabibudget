"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useIdentityToken, usePrivy } from "@privy-io/react-auth";
import { auth } from "../services/api";

export default function PrivyGoogleButton() {
  const { ready, authenticated, login, getAccessToken } = usePrivy();
  const { identityToken } = useIdentityToken();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const attemptStarted = useRef(false);

  const finishSabiBudgetSignIn = useCallback(async () => {
    if (attemptStarted.current || !ready || !authenticated || !identityToken) return;
    attemptStarted.current = true;
    setBusy(true);
    setError("");

    try {
      const accessToken = await getAccessToken();
      if (!accessToken) throw new Error("Privy did not return an access token. Please try again.");
      await auth.signInWithPrivy(accessToken, identityToken);
      window.location.reload();
    } catch (cause) {
      attemptStarted.current = false;
      setError(cause instanceof Error ? cause.message : "Google sign-in could not be completed.");
      setBusy(false);
    }
  }, [ready, authenticated, identityToken, getAccessToken]);

  useEffect(() => {
    void finishSabiBudgetSignIn();
  }, [finishSabiBudgetSignIn]);

  const handleClick = () => {
    setError("");
    if (authenticated) {
      attemptStarted.current = false;
      void finishSabiBudgetSignIn();
      return;
    }
    login();
  };

  return (
    <div className="privy-social-wrap">
      <button
        className="privy-google-btn"
        type="button"
        onClick={handleClick}
        disabled={!ready || busy}
      >
        <span className="privy-google-mark" aria-hidden="true">G</span>
        {busy ? "Signing in securely…" : "Continue with Google"}
      </button>
      {error && <p className="privy-social-error" role="alert">{error}</p>}
    </div>
  );
}
