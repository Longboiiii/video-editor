// Memory limits (in bytes)
export const MEMORY_LIMITS = {
  MAX_RESOLUTION: '1080p' as const,
  MAX_VIDEO_PIXELS: 1920 * 1080,
};

// Get available memory in MB (if browser supports it)
export function getAvailableMemory(): number | null {
  // Legacy heuristic: return JS heap size limit (V8) if available
  if (typeof performance !== 'undefined' && (performance as any).memory) {
    const memory = (performance as any).memory;
    const availableMB = memory.jsHeapSizeLimit / 1024 / 1024;
    return availableMB;
  }
  // Fallback to approximate device RAM (in GB) if available
  if (typeof navigator !== 'undefined' && (navigator as any).deviceMemory) {
    const gb = (navigator as any).deviceMemory;
    return gb * 1024;
  }
  return null;
}

// More accurate, async measurement using the new API when available.
// Returns an object with estimated bytes used by the page (user-agent specific), and fallback info.
export async function measureUserAgentMemory(): Promise<{ usedBytes?: number; usedMB?: number; deviceMemoryGB?: number } | null> {
  try {
    if (typeof performance !== 'undefined' && typeof (performance as any).measureUserAgentSpecificMemory === 'function') {
      const res = await (performance as any).measureUserAgentSpecificMemory();
      // res may be an array in some implementations; handle both shapes
      const value = Array.isArray(res) ? res[0] : res;
      const used = (value && typeof value.bytes === 'number') ? value.bytes : undefined;
      return {
        usedBytes: used,
        usedMB: used ? Math.round(used / 1024 / 1024) : undefined,
        deviceMemoryGB: typeof (navigator as any).deviceMemory === 'number' ? (navigator as any).deviceMemory : undefined,
      };
    }
  } catch (e) {
    // measurement may be blocked or unsupported; ignore
  }

  // Fallback: provide rough JS heap free estimate if available
  if (typeof performance !== 'undefined' && (performance as any).memory) {
    const memory = (performance as any).memory;
    const used = memory.usedJSHeapSize;
    return {
      usedBytes: used,
      usedMB: Math.round(used / 1024 / 1024),
      deviceMemoryGB: typeof (navigator as any).deviceMemory === 'number' ? (navigator as any).deviceMemory : undefined,
    };
  }

  return null;
}
// Note: explicit preflight heuristics removed. Use `measureUserAgentMemory()` to display
// measured usage and let user decide. We keep `getAvailableMemory()` for a legacy fallback.
