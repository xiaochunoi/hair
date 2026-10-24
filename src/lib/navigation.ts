export function safeInternalPath(value: string | null | undefined, fallback = "/upload") {
  const path = value?.trim();
  if (!path || !path.startsWith("/") || path.startsWith("//") || path.includes("\\") || path.includes("://")) return fallback;
  return path;
}
