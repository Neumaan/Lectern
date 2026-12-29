import { expect, test } from "vitest";
import { parseApiTrustProxyEnv, parseStagingInventory } from "../../index.ts";

const invalid = "Invalid API_TRUST_PROXY. Supply false or a comma-separated IP/CIDR allowlist.";

test.each([
  [undefined, false],
  [" false ", false],
  ["::1", "::1"],
  ["192.0.2.0/24", "192.0.2.0/24"],
  ["192.0.2.10, 2001:db8::/32 ,198.51.100.7", ["192.0.2.10", "2001:db8::/32", "198.51.100.7"]],
])("reads API_TRUST_PROXY %j as %j", (raw, expected) => {
  expect(parseApiTrustProxyEnv({ API_TRUST_PROXY: raw })).toEqual(expected);
});

test.each(["", "False", "10.0.0.1,", "10.0.0.256", "0.0.0.0/0", "::/0", "198.51.100.0/00", "proxy.internal"])(
  "refuses API_TRUST_PROXY %j",
  (raw) => {
    expect(() => parseApiTrustProxyEnv({ API_TRUST_PROXY: raw })).toThrow(invalid);
  },
);

const clerkHost = "brave-lynx-34.clerk.accounts.dev";
const stagingEnv = {
  STAGING_BASE_DOMAIN: "lectern-proxy.example",
  CLOUDFLARE_ACCOUNT_ID: "fedcba9876543210fedcba9876543210",
  NEON_STAGING_HOST: "ep-brave-lake-z9y8x7.us-east-1.aws.neon.tech",
  NEON_STAGING_DATABASE: "lectern_proxy",
  CLERK_STAGING_ISSUER: `https://${clerkHost}`,
  CLERK_STAGING_PUBLISHABLE_KEY: `pk_test_${btoa(`${clerkHost}$`)}`,
};

test.each(["false", "203.0.113.9", " 203.0.113.0/24 , fd12:3456::/48 "])(
  "writes the staging allowlist %j back in a form the API reads as the same value",
  (raw) => {
    const synced = parseStagingInventory({ ...stagingEnv, STAGING_API_TRUST_PROXY: raw }).targets.api.env;
    expect(parseApiTrustProxyEnv(synced)).toEqual(parseApiTrustProxyEnv({ API_TRUST_PROXY: raw }));
    expect(synced["API_TRUST_PROXY"]).toBe(
      raw
        .split(",")
        .map((entry) => entry.trim())
        .join(","),
    );
  },
);
