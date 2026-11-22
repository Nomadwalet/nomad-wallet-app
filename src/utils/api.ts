export async function parseApiJson<T = Record<string, any>>(
  response: Response,
  fallbackError = "API request failed"
): Promise<T> {
  const raw = await response.text();
  if (!raw) {
    throw new Error(`${fallbackError} (HTTP ${response.status})`);
  }
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
    throw new Error(`Unexpected server response (HTTP ${response.status})`);
  }
  const parsed = JSON.parse(trimmed);
  if (!response.ok) {
    throw new Error(parsed?.error || `${fallbackError} (HTTP ${response.status})`);
  }
  return parsed as T;
}
