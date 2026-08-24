import { useEffect, useState } from "react";
import { ApiError, clearToken, getAggregate, getDashboard, type AggregateMetrics, type AggregateMetricsHistoryEntry } from "./api";

/// One-page aggregate admin dashboard (spec §45) — every number here is a
/// de-identified count; this component has no way to render a name, phone
/// number, email, or document, because AggregateMetrics has no such field.
export function Dashboard({ onSignedOut }: { onSignedOut: () => void }) {
  const [current, setCurrent] = useState<AggregateMetrics | null>(null);
  const [history, setHistory] = useState<AggregateMetricsHistoryEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([getDashboard(), getAggregate(14)])
      .then(([dashboard, aggregate]) => {
        setCurrent(dashboard);
        setHistory(aggregate.history);
      })
      .catch((err) => {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          setError(err.status === 403 ? "This account is not authorized for admin access." : "Your session expired — please sign in again.");
        } else {
          setError("Couldn't load dashboard metrics.");
        }
      })
      .finally(() => setLoading(false));
  }, []);

  function handleLogout() {
    clearToken();
    onSignedOut();
  }

  return (
    <main style={styles.screen}>
      <header style={styles.header}>
        <h1 style={styles.heading}>EduBell Admin</h1>
        <button style={styles.logoutButton} onClick={handleLogout}>
          Log out
        </button>
      </header>

      {loading && <p>Loading…</p>}
      {error && <p style={styles.error}>{error}</p>}

      {current && (
        <>
          <section style={styles.tileRow}>
            <Tile label="Accounts" value={current.accounts.total} sub={`${current.accounts.active} active · ${current.accounts.deletedLast30Days} deleted (30d)`} />
            <Tile label="Children" value={current.children.total} sub={`${current.children.active} active`} />
            <Tile label="Notifications sent (7d)" value={current.notifications.sentLast7Days} sub={`${current.notifications.failedLast7Days} failed`} />
          </section>

          <section style={styles.grid}>
            <BreakdownTable title="Documents by status" counts={current.documentsByStatus} />
            <BreakdownTable title="Events by type" counts={current.eventsByType} />
            <BreakdownTable title="Events by confidence outcome" counts={current.eventsByConfidenceOutcome} />
          </section>

          <section style={styles.section}>
            <h2 style={styles.sectionTitle}>Account growth (last {history.length} days)</h2>
            {history.length === 0 ? (
              <p style={styles.muted}>No snapshots recorded yet — the daily snapshot cron populates this over time.</p>
            ) : (
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>Date</th>
                    <th style={styles.th}>Accounts</th>
                    <th style={styles.th}>Children</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((entry) => (
                    <tr key={entry.snapshotDate}>
                      <td style={styles.td}>{new Date(entry.snapshotDate).toLocaleDateString()}</td>
                      <td style={styles.td}>{entry.metrics.accounts.total}</td>
                      <td style={styles.td}>{entry.metrics.children.total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <p style={styles.generatedAt}>Generated {new Date(current.generatedAt).toLocaleString()}</p>
        </>
      )}
    </main>
  );
}

function Tile({ label, value, sub }: { label: string; value: number; sub: string }) {
  return (
    <div style={styles.tile}>
      <div style={styles.tileLabel}>{label}</div>
      <div style={styles.tileValue}>{value}</div>
      <div style={styles.tileSub}>{sub}</div>
    </div>
  );
}

function BreakdownTable({ title, counts }: { title: string; counts: Record<string, number> }) {
  const entries = Object.entries(counts).filter(([, count]) => count > 0);
  return (
    <div style={styles.card}>
      <h3 style={styles.cardTitle}>{title}</h3>
      {entries.length === 0 ? (
        <p style={styles.muted}>None yet.</p>
      ) : (
        <table style={styles.table}>
          <tbody>
            {entries.map(([key, count]) => (
              <tr key={key}>
                <td style={styles.td}>{key}</td>
                <td style={{ ...styles.td, textAlign: "right", fontWeight: 600 }}>{count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  screen: { fontFamily: "system-ui, sans-serif", padding: 32, maxWidth: 960, margin: "0 auto", color: "#111" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 },
  heading: { margin: 0, fontSize: 22 },
  logoutButton: { padding: "8px 14px", borderRadius: 8, border: "1px solid #ccc", background: "#fff", cursor: "pointer" },
  error: { color: "#dc2626" },
  tileRow: { display: "flex", gap: 16, marginBottom: 24, flexWrap: "wrap" },
  tile: { flex: "1 1 220px", background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: 20 },
  tileLabel: { fontSize: 13, color: "#666" },
  tileValue: { fontSize: 32, fontWeight: 700, margin: "4px 0" },
  tileSub: { fontSize: 12, color: "#888" },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16, marginBottom: 24 },
  card: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: 16 },
  cardTitle: { margin: "0 0 12px", fontSize: 14 },
  section: { marginBottom: 24 },
  sectionTitle: { fontSize: 16, marginBottom: 12 },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 },
  th: { textAlign: "left", padding: "6px 8px", borderBottom: "1px solid #e5e7eb", color: "#666" },
  td: { padding: "6px 8px", borderBottom: "1px solid #f1f1f1" },
  muted: { color: "#888", fontSize: 13 },
  generatedAt: { fontSize: 12, color: "#999" },
};
