// Tiny in-memory TTL cache for shared sys_* rows (team accounts,
// appointment settings). Per serverless instance: a write through this
// instance invalidates/primes the cache immediately; other instances see
// the change within the TTL (30s). That staleness bound is acceptable for
// settings/team reads and removes a database round-trip from hot paths
// (every team-token gateway request, every online booking check).

export function createTtlCache(ttlMs = 30 * 1000) {
  let entry = null; // { value, expiresAt }
  return {
    get(now = Date.now()) {
      if (entry && now < entry.expiresAt) return entry.value;
      entry = null;
      return undefined;
    },
    set(value, now = Date.now()) {
      entry = { value, expiresAt: now + ttlMs };
    },
    invalidate() {
      entry = null;
    }
  };
}
