const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function allowedRequestOrigin(
  origin: string | null,
  expectedOrigin: string,
  options: { required: boolean; localDevelopment: boolean },
) {
  if (!origin) return !options.required;
  if (origin === expectedOrigin) return true;
  if (!options.localDevelopment) return false;

  try {
    const actual = new URL(origin);
    const expected = new URL(expectedOrigin);
    // A browser Origin has no path, credentials, query or fragment. Only
    // loopback aliases for the same local application may be interchanged.
    return (
      origin === actual.origin &&
      expectedOrigin === expected.origin &&
      loopbackHosts.has(actual.hostname) &&
      loopbackHosts.has(expected.hostname) &&
      ["http:", "https:"].includes(actual.protocol) &&
      actual.protocol === expected.protocol &&
      actual.port === expected.port
    );
  } catch {
    return false;
  }
}
