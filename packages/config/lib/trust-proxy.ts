import { z } from "zod";
import type { EnvRecord } from "./deployment-settings.ts";

const proxyAddress = z
  .union([z.ipv4(), z.ipv6(), z.cidrv4(), z.cidrv6()])
  .refine((entry) => !/\/0+$/u.test(entry));
const proxyList = z.tuple([proxyAddress]).rest(proxyAddress);
export const trustProxySchema = z
  .string()
  .trim()
  .transform((raw) => (raw === "false" ? false : raw.split(",").map((entry) => entry.trim())))
  .pipe(
    z.union([
      z.literal(false),
      proxyList.transform(([first, ...rest]) => (rest.length === 0 ? first : [first, ...rest])),
    ]),
  )
  .default(false);

export type ApiTrustProxy = z.infer<typeof trustProxySchema>;

export function parseApiTrustProxyEnv(env: EnvRecord): ApiTrustProxy {
  const value = trustProxySchema.safeParse(env["API_TRUST_PROXY"]);
  if (!value.success)
    throw new Error("Invalid API_TRUST_PROXY. Supply false or a comma-separated IP/CIDR allowlist.");
  return value.data;
}

/** Writes a parsed trust-proxy value back in the `API_TRUST_PROXY` env format. */
export function formatTrustProxy(value: ApiTrustProxy): string {
  return Array.isArray(value) ? value.join(",") : String(value);
}
