import { useState } from "react";
import { getStoredToken } from "./api";
import { Login } from "./Login";
import { Dashboard } from "./Dashboard";

/// One-page aggregate admin dashboard (spec §45), gated behind admin sign-in
/// (Part 29) — a separate SPA from the mobile app (Decision D9), so admin
/// auth/role logic never ships in the public app-store binary.
export function App() {
  const [signedIn, setSignedIn] = useState(() => getStoredToken() !== null);

  return signedIn ? <Dashboard onSignedOut={() => setSignedIn(false)} /> : <Login onSignedIn={() => setSignedIn(true)} />;
}
