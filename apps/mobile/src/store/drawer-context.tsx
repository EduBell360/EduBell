import React, { createContext, useCallback, useContext, useMemo, useState } from "react";

interface DrawerContextValue {
  isOpen: boolean;
  open: () => void;
  close: () => void;
}

const DrawerContext = createContext<DrawerContextValue | undefined>(undefined);

/// Backs the side menu (see AppDrawer.tsx) — wraps the (app) group's Stack
/// so any screen's ScreenHeader can open it via the menu button.
export function DrawerProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);
  const value = useMemo(() => ({ isOpen, open, close }), [isOpen, open, close]);
  return <DrawerContext.Provider value={value}>{children}</DrawerContext.Provider>;
}

export function useDrawer(): DrawerContextValue {
  const ctx = useContext(DrawerContext);
  if (!ctx) {
    throw new Error("useDrawer() must be called within a DrawerProvider (see app/(app)/_layout.tsx).");
  }
  return ctx;
}
