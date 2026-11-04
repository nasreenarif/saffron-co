import "server-only";
export async function supabase<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
): Promise<T> {
  const url = process.env.SUPABASE_URL,
    key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Database connection is not configured.");
  const response = await fetch(`${url.replace(/\/$/, "")}${path}`, {
    ...options,
    cache: "no-store",
    signal: options.signal
      ? AbortSignal.any([options.signal, AbortSignal.timeout(12000)])
      : AbortSignal.timeout(12000),
    headers: {
      apikey: token ? process.env.SUPABASE_ANON_KEY! : key,
      ...(token || !key.startsWith("sb_secret_")
        ? { Authorization: `Bearer ${token || key}` }
        : {}),
      "Content-Type": "application/json",
      ...options.headers,
    },
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    console.error("Database request failed", {
      status: response.status,
      code: problem.code,
    });
    throw new Error(
      response.status === 401
        ? "Please sign in again."
        : problem.code === "P0001"
          ? problem.message
          : "The store service is temporarily unavailable. Please try again.",
    );
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}
export const rpc = <T>(name: string, input: unknown) =>
  supabase<T>(`/rest/v1/rpc/${name}`, {
    method: "POST",
    body: JSON.stringify(input),
  });
