export const VERDICTA_GEMINI_MODELS = [
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash",
  "gemini-3-flash-preview",
] as const;

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout (${timeoutMs}ms) on ${label}`)), timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/**
 * Runs a Gemini API operation with automatic failover across verified fast models
 * on transient 404/429/503, timeout, or high-demand errors.
 */
export async function withVerdictaModelFallback<T>(
  run: (modelName: string) => Promise<T>,
  timeoutMs = 18000,
): Promise<T> {
  let lastErr: unknown;
  for (const modelName of VERDICTA_GEMINI_MODELS) {
    try {
      return await withTimeout(run(modelName), timeoutMs, modelName);
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const transient =
        msg.includes("503") ||
        msg.includes("429") ||
        msg.includes("high demand") ||
        msg.includes("404") ||
        msg.includes("Timeout");
      if (!transient) throw err;
    }
  }
  throw lastErr;
}
