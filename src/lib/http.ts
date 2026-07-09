export function jsonError(message: string, status = 400, code = "BAD_REQUEST", details?: unknown) {
  return Response.json({ code, message, details }, { status });
}

export function assertString(value: unknown, name: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${name} is required`);
  }
  return value;
}

export function publicAssetUrl(assetId: string) {
  return `/api/assets/${assetId}/file`;
}
