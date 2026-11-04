export type EmailConfig = {
  apiKey: string;
  from: string;
  testRecipient?: string;
};
const mailbox =
  /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9.-]*[A-Z0-9])?\.[A-Z]{2,}$/i;
export function senderAddress(from: string) {
  if (/[\r\n]/.test(from)) throw new Error("Invalid email sender.");
  const address = from.match(/^[^<>]*<([^<>]+)>$/)?.[1] ?? from;
  if (!mailbox.test(address)) throw new Error("Invalid email sender.");
  return address.toLowerCase();
}
export function validateEmailConfig(config: EmailConfig) {
  if (!config.apiKey?.trim())
    throw new Error("Configure the email service first.");
  const sender = senderAddress(config.from);
  if (config.testRecipient !== undefined && !mailbox.test(config.testRecipient))
    throw new Error("Configure a valid email test recipient.");
  if (sender.endsWith("@resend.dev") && !config.testRecipient)
    throw new Error("The Resend test sender requires an email test recipient.");
  return config;
}
export function readEmailConfig(
  env: NodeJS.ProcessEnv = process.env,
): EmailConfig {
  return validateEmailConfig({
    apiKey: env.RESEND_API_KEY?.trim() || "",
    from: env.EMAIL_FROM?.trim() || "",
    ...(env.EMAIL_TEST_RECIPIENT?.trim()
      ? { testRecipient: env.EMAIL_TEST_RECIPIENT.trim().toLowerCase() }
      : {}),
  });
}
export function assertEmailRecipient(config: EmailConfig, recipient: string) {
  validateEmailConfig(config);
  if (!mailbox.test(recipient)) throw new Error("Invalid email recipient.");
  if (
    config.testRecipient &&
    recipient.toLowerCase() !== config.testRecipient.toLowerCase()
  )
    throw new Error("Email testing is restricted to the configured recipient.");
}
export function emailReadyForLaunch(env: NodeJS.ProcessEnv = process.env) {
  try {
    const config = readEmailConfig(env);
    return (
      !config.testRecipient &&
      !senderAddress(config.from).endsWith("@resend.dev")
    );
  } catch {
    return false;
  }
}
