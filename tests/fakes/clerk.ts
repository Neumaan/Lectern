export const approvedClerkToken = "offline-approved-session";

export function verifyClerkFixture(token: string) {
  return Promise.resolve(token === approvedClerkToken);
}
export function recordClerkCookies() {
  const domains: string[] = [];
  return {
    domains,
    setCookie({ domain }: { domain: string }) {
      domains.push(domain);
      return Promise.resolve();
    },
  };
}

export function clerkFixture(workspaceOrigin: string, status = "active") {
  const issuer = "https://clerk.example.test";
  const user = "user_fixture";
  const session = "sess_fixture";
  return {
    options: { issuer, workspaceOrigin },
    provider: {
      verify(token: string) {
        return Promise.resolve(
          token === approvedClerkToken
            ? { iss: issuer, azp: workspaceOrigin, sid: session, sub: user, sts: "active" }
            : undefined,
        );
      },
      session(id: string) {
        return Promise.resolve(id === session ? { status, user_id: user } : undefined);
      },
    },
  };
}
