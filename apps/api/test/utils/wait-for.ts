/// LocalInProcessQueueProvider delivers via `setImmediate` (never blocks the
/// publisher — see its own doc comment), so a test that simulates the
/// worker's callback by publishing straight onto the queue needs to poll
/// for the resulting DB write rather than assert immediately after
/// `enqueue()` resolves.
export async function waitFor<T>(check: () => Promise<T | undefined | null | false>, timeoutMs = 3000, intervalMs = 25): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const result = await check();
    if (result) return result;
    if (Date.now() > deadline) {
      throw new Error(`waitFor: condition not met within ${timeoutMs}ms`);
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
