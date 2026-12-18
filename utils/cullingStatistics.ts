// Finite pixel measurements only. Partition scratch storage in place so the
// element at rank k is exactly the one a full numeric sort would return.
type Samples = Float32Array | Float64Array;

export function selectRank(values: Samples, k: number): number {
  let lo = 0, hi = values.length - 1;
  // Bound work for adversarial patterns. Small tails use the native typed sort.
  let budget = 4 * values.length;
  while (hi - lo > 32 && budget >= hi - lo + 1) {
    budget -= hi - lo + 1;
    const pivot = values[(lo + hi) >>> 1];
    let left = lo, right = hi;
    while (left <= right) {
      while (values[left] < pivot) left++;
      while (values[right] > pivot) right--;
      if (left <= right) {
        const tmp = values[left];
        values[left++] = values[right];
        values[right--] = tmp;
      }
    }
    if (k <= right) hi = right;
    else if (k >= left) lo = left;
    else return pivot;
  }
  values.subarray(lo, hi + 1).sort();
  return values[k];
}

export function sampleMedian(values: Samples): number {
  if (!values.length) return 0;
  const mid = values.length >>> 1;
  const upper = selectRank(values, mid);
  if (values.length % 2) return upper;
  // The lower partition is unordered, but contains exactly the lower half.
  let lower = values[0];
  for (let i = 1; i < mid; i++) if (values[i] > lower) lower = values[i];
  return (lower + upper) / 2;
}
