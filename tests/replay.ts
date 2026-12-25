// Synthetic counters for intercepted browsers only. No network measurements.
export function replayRoute() {
  const methods = [
    'eth_chainId',
    'eth_getTransactionDataAndReceipt',
    'eth_getBlockByNumber',
    'eth_getBlockByNumber',
    'eth_getCode',
    'eth_getCode',
    'eth_getCode',
    'eth_call',
  ]
  const jobObserver = {
    threads: 1,
    setupSockets: 0,
    activeSockets: 0,
    topologyTCP: 0,
    gatewayTCP: 0,
    otherTCP: 0,
    protectedTCP: 0,
    protectedDNS: 0,
    udp: 0,
    undiciRequests: 0,
    httpRequests: 0,
    blocked: 0,
    protectedHTTP: 0,
    loopbackSockets: 0,
    lookups: 0,
    active: 0,
    dispatches: 0,
  }
  return {
    jobObserver,
    observer: {
      ...jobObserver,
      topologyTCP: 1,
      gatewayTCP: 1,
      setupSockets: 2,
      setupMs: 4,
      dispatches: 8,
      requests: 8,
      state: 'ready' as const,
    },
    calls: methods.map((method) => ({ method, ok: true, ms: 1 })),
    elapsedMs: 10,
    setupMs: 4,
    completedAt: Date.now(),
  }
}
