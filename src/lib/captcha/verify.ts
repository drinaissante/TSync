import { headers } from "next/headers";

export async function clientIp() {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || h.get("x-real-ip") || "unknown";
}

/** Server-side hCaptcha check. Throws if the secret is missing so misconfiguration is visible. */
export async function verifyHcaptcha(token: string, ip: string): Promise<boolean> {
  const secret = process.env.HCAPTCHA_SECRET_KEY;
  if (!secret) throw new Error("CAPTCHA is not configured on the server.");
  const body = new URLSearchParams({ secret, response: token, remoteip: ip });
  const res = await fetch("https://api.hcaptcha.com/siteverify", { method: "POST", body });
  const data = (await res.json()) as { success: boolean };
  return data.success === true;
}
