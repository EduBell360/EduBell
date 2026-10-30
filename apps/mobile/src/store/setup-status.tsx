import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Account, Child } from "@edubell/shared-types";
import { apiClient } from "../api/client";
import { useAuth } from "./auth-context";

export type SetupState = "checking" | "needs-profile" | "needs-child" | "complete";

interface SetupStatusValue {
  state: SetupState;
  /// Re-derives state from GET /parents/me + GET /children — call after a
  /// setup step's submit succeeds so the (app)/_layout.tsx gate advances
  /// immediately, without waiting for a fresh login.
  refresh: () => Promise<void>;
}

const SetupStatusContext = createContext<SetupStatusValue | undefined>(undefined);

/// Mandatory first-time setup gate (parent profile + at least one child).
/// There's no "onboarding complete" flag anywhere in the schema — this is a
/// deliberate, explicit decision (see the approved plan) to derive "needs
/// setup" purely from data state (blank display name and/or zero children)
/// rather than adding a backend isNewAccount-style field. Re-checked every
/// time a session starts (status -> "authenticated"), not just a literal
/// first-ever login, so it self-heals if a parent quits mid-setup.
export function SetupStatusProvider({ children }: { children: React.ReactNode }) {
  const { status, logout } = useAuth();
  const [state, setState] = useState<SetupState>("checking");
  // Avoids a stale response from a slow refresh() landing after a newer one
  // (e.g. two rapid setup-step submits) overwriting a more current state.
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const [profile, kids] = await Promise.all([
        apiClient.get<Account>("/parents/me"),
        apiClient.get<Child[]>("/children"),
      ]);
      if (id !== requestId.current) return;
      const profileComplete = Boolean(profile.displayName?.trim());
      const childrenComplete = kids.length > 0;
      setState(!profileComplete ? "needs-profile" : !childrenComplete ? "needs-child" : "complete");
    } catch {
      // A stale/expired session (or any other failure) must not strand the
      // gate in "checking" forever, which would render a permanent blank
      // screen (see (app)/_layout.tsx) with no way to reach Settings/logout.
      // Clearing the session bounces to login, same as any other 401.
      if (id !== requestId.current) return;
      await logout();
    }
  }, [logout]);

  useEffect(() => {
    if (status === "authenticated") {
      refresh();
    } else {
      // A different account may log in next — don't carry over a stale
      // "complete" from the previous session.
      setState("checking");
    }
  }, [status, refresh]);

  return <SetupStatusContext.Provider value={{ state, refresh }}>{children}</SetupStatusContext.Provider>;
}

export function useSetupStatus(): SetupStatusValue {
  const ctx = useContext(SetupStatusContext);
  if (!ctx) {
    throw new Error("useSetupStatus() must be called within a SetupStatusProvider (see app/(app)/_layout.tsx).");
  }
  return ctx;
}
