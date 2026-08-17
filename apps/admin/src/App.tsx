/// One-page aggregate admin dashboard (spec §45). Part 1: static shell only.
/// Part 29 wires this to GET /api/v1/admin/dashboard and adds the admin-only
/// auth guard (separate from parent auth, spec §48) — never renders phone
/// numbers, child names, or raw documents (spec §45).
export function App() {
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: 32 }}>
      <h1>EduBell Admin</h1>
      <p>Aggregate metrics dashboard — wired in Part 29.</p>
    </main>
  );
}
