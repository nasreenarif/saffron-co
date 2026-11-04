import { timingSafeEqual } from "node:crypto";
export function validCronAuthorization(
  actual: string | null,
  secret: string | undefined,
) {
  if (!secret || !actual) return false;
  const received = Buffer.from(actual),
    expected = Buffer.from("Bearer " + secret);
  return (
    received.length === expected.length && timingSafeEqual(received, expected)
  );
}
