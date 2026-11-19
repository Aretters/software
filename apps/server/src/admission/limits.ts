type Bucket = { tokens: number; time: number }

export function throttle(burst: number, refill: number, capacity = 4000) {
  const buckets = new Map<string, Bucket>()
  return (key: string, now = performance.now()) => {
    let bucket = buckets.get(key)
    if (!bucket) {
      if (buckets.size >= capacity) {
        for (const [id, b] of buckets) if (now - b.time >= burst / refill * 1000) buckets.delete(id)
        if (buckets.size >= capacity) return false
      }
      bucket = { tokens: burst, time: now }
      buckets.set(key, bucket)
    }
    bucket.tokens = Math.min(burst, bucket.tokens + Math.max(0, now - bucket.time) / 1000 * refill)
    bucket.time = now
    if (bucket.tokens < 1) return false
    bucket.tokens--
    return true
  }
}
