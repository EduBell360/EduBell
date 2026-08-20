import { useState } from "react";
import { ApiError, requestOtp, storeToken, verifyOtp } from "./api";

/// Admin sign-in (Part 29) — the same phone+email OTP flow every parent
/// uses (see api.ts's doc comment), just with only the email field shown:
/// an admin's account already exists and already has both identifiers.
export function Login({ onSignedIn }: { onSignedIn: () => void }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRequestOtp(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await requestOtp(email.trim());
      if (result.status === "NEEDS_SECOND_IDENTIFIER") {
        setError("No admin account found for that email.");
        return;
      }
      setStep("code");
    } catch {
      setError("Couldn't send a code. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await verifyOtp(email.trim(), code.trim());
      storeToken(result.accessToken);
      onSignedIn();
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? "Invalid or expired code." : "Couldn't verify that code.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={styles.screen}>
      <div style={styles.card}>
        <h1 style={styles.heading}>EduBell Admin</h1>
        {step === "email" ? (
          <form onSubmit={handleRequestOtp}>
            <label style={styles.label}>Admin email</label>
            <input
              style={styles.input}
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@example.com"
              autoFocus
            />
            <button style={styles.button} type="submit" disabled={loading}>
              {loading ? "Sending…" : "Send code"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerify}>
            <label style={styles.label}>Code sent to {email}</label>
            <input
              style={styles.input}
              type="text"
              inputMode="numeric"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="123456"
              autoFocus
            />
            <button style={styles.button} type="submit" disabled={loading}>
              {loading ? "Verifying…" : "Verify"}
            </button>
          </form>
        )}
        {error && <p style={styles.error}>{error}</p>}
      </div>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  screen: {
    fontFamily: "system-ui, sans-serif",
    minHeight: "100vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "#f4f5f7",
  },
  card: {
    background: "#fff",
    padding: 32,
    borderRadius: 12,
    boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
    width: 320,
  },
  heading: { margin: "0 0 24px", fontSize: 20 },
  label: { display: "block", fontSize: 13, color: "#555", marginBottom: 6 },
  input: { width: "100%", padding: "10px 12px", fontSize: 15, borderRadius: 8, border: "1px solid #ccc", marginBottom: 16, boxSizing: "border-box" },
  button: { width: "100%", padding: "10px 12px", fontSize: 15, borderRadius: 8, border: "none", background: "#2563eb", color: "#fff", cursor: "pointer" },
  error: { color: "#dc2626", fontSize: 13, marginTop: 12 },
};
