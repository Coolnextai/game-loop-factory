// Scripted provider for tests and offline demos. `script` is an array of
// answers (objects) or a function (request, callIndex) -> answer.
export function createMockProvider({ script = [], usdPerCall = 0.01, costPerCall = usdPerCall, currency = 'USD' } = {}) {
  let calls = 0;
  return {
    name: 'mock',
    model: 'mock',
    currency,
    typicalCallCost: costPerCall,
    get calls() { return calls; },
    async json(request) {
      const i = calls++;
      const answer = typeof script === 'function' ? script(request, i) : script[i % Math.max(1, script.length)];
      if (answer instanceof Error) throw answer;
      return { data: structuredClone(answer), usage: { inputTokens: 1000, outputTokens: 200, cost: costPerCall, currency }, model: 'mock' };
    },
  };
}
