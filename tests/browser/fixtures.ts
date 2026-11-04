import { test as base, expect, type APIRequestContext } from "@playwright/test";

export const baseURL = process.env.TEST_BASE_URL!;
export async function signInStaff(request: APIRequestContext) {
  const response = await request.post(baseURL + "/api/auth", {
    headers: {
      Origin: baseURL,
      "x-forwarded-for": "staff-test-" + crypto.randomUUID(),
    },
    data: {
      email: process.env.TEST_STAFF_EMAIL,
      password: process.env.TEST_STAFF_PASSWORD,
    },
  });
  expect(response.status()).toBe(200);
}
export const test = base.extend<{ staffApi: APIRequestContext }>({
  staffApi: async ({ playwright }, use) => {
    const context = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: { Origin: baseURL },
    });
    await signInStaff(context);
    await use(context);
    await context.delete("/api/auth");
    await context.dispose();
  },
});
export { expect };
