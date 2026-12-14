// DeepSeek Flash peak cache-miss rates, 2026-12-14, in nano-USD per token.
// https://api-docs.deepseek.com/quick_start/pricing/
const cost = (input, output) => input * 300 + output * 1200;
export const limits = Object.freeze({ calls: 8, tokens: 12000, nanoUsd: 6000000 });

// One ledger per sequential study invocation, shared across cases, arms and retries.
export function studyBudget(save) {
  const state = { limits, calls: 0, input: 0, output: 0, estimatedNanoUsd: 0, pending: null, stopped: false };
  const record = () => save({ ...state });
  const stop = () => {
    state.stopped = true;
    record();
    throw new Error('budget');
  };
  return {
    get stopped() { return state.stopped; },
    async generate(request, send) {
      if (state.pending || state.stopped) throw new Error('budget');
      const output = request.maxTokens;
      if ((request.model && request.model !== 'deepseek-flash') || !Number.isSafeInteger(output) || output < 1 || output > 512) return stop();
      // Conservative UTF-8 envelope for the two text messages plus chat framing.
      const input = Buffer.byteLength(request.system) + Buffer.byteLength(request.prompt) + 256;
      if (state.calls >= limits.calls || state.input + state.output + input + output > limits.tokens ||
          state.estimatedNanoUsd + cost(input, output) > limits.nanoUsd) return stop();
      state.pending = { input, output, nanoUsd: cost(input, output) };
      state.calls++;
      record();
      let result;
      try { result = await send(); } catch { return stop(); }
      const usage = result?.ok && result.value;
      if (!usage || usage.model !== 'deepseek-flash' || !Number.isSafeInteger(usage.inputTokens) || usage.inputTokens <= 0 ||
          !Number.isSafeInteger(usage.outputTokens) || usage.outputTokens < 0) return stop();
      state.input += usage.inputTokens;
      state.output += usage.outputTokens;
      state.estimatedNanoUsd = cost(state.input, state.output);
      state.pending = null;
      if (usage.inputTokens > input || usage.outputTokens > output) return stop();
      record();
      return result;
    },
  };
}
