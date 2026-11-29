export const VERDICTA_GEMINI_MODELS = [
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash",
  "gemini-3-flash-preview",
] as const;

const MODEL_TIMEOUTS_MS: Record<string, number> = {
  "gemini-3.1-flash-lite": 15000,
  "gemini-2.5-flash": 18000,
  "gemini-3-flash-preview": 25000,
};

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
  run: (modelName: string, timeoutMs: number) => Promise<T>,
  timeoutMsOverride?: number,
): Promise<T> {
  let lastErr: unknown;
  for (const modelName of VERDICTA_GEMINI_MODELS) {
    const stepTimeout = timeoutMsOverride ?? MODEL_TIMEOUTS_MS[modelName] ?? 20000;
    const t0 = Date.now();
    try {
      return await withTimeout(run(modelName, stepTimeout), stepTimeout, modelName);
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn("[verdicta/ai] model skipped", {
        modelName,
        elapsedMs: Date.now() - t0,
        error: msg.slice(0, 220),
      });
      const transient =
        msg.includes("503") ||
        msg.includes("429") ||
        msg.includes("high demand") ||
        msg.includes("404") ||
        msg.includes("Timeout") ||
        msg.includes("aborted");
      if (!transient) throw err;
    }
  }
  throw lastErr;
}
