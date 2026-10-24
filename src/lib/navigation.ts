export function safeInternalPath(value: string | null | undefined, fallback = "/upload") {
  const path = value?.trim();
  if (!path || !path.startsWith("/") || path.startsWith("//") || path.includes("\\") || path.includes("://")) return fallback;
  return path;
}

export function postAuthPath(value: string | null | undefined, isSuperAdmin = false) {
  const path = safeInternalPath(value);
  if (!isSuperAdmin && (path === "/admin" || path.startsWith("/admin/"))) return "/upload";
  return path;
}
