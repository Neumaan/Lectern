export type FixtureSessionStatus = "active" | "revoked" | "unavailable";

export type FixtureUserProfile = {
  email?: string | null;
  emailVerified?: boolean;
  google?: {
    firstName?: string | null;
    lastName?: string | null;
    avatarUrl?: string | null;
    verified?: boolean;
  };
};

export const fixtureEmailChangeCodes = { valid: "424242", expired: "111111" } as const;

type FixtureEmailRecord = {
  id: string;
  email_address: string;
  verification: { status: string };
};

function initialFixtureEmails(subject: string, sessionName: string, profile?: FixtureUserProfile) {
  const emailId = `idn_${sessionName}_email`;
  const email = profile?.email === undefined ? `${subject}@example.test` : profile.email;
  const emailAddresses: FixtureEmailRecord[] =
    email === null
      ? []
      : [
          {
            id: emailId,
            email_address: email,
            verification: { status: profile?.emailVerified === false ? "unverified" : "verified" },
          },
        ];
  return { primaryEmailId: email === null ? null : emailId, emailAddresses };
}

type BuildFixtureUserInput = {
  subject: string;
  sessionName: string;
  profile: FixtureUserProfile | undefined;
  emailAddresses: FixtureEmailRecord[];
  primaryEmailId: string | null;
};

function buildFixtureUser(input: BuildFixtureUserInput) {
  const google = input.profile?.google;
  const externalAccounts =
    google === undefined
      ? []
      : [
          {
            id: `ext_${input.sessionName}_google`,
            provider: "oauth_google",
            first_name: google.firstName ?? null,
            last_name: google.lastName ?? null,
            avatar_url: google.avatarUrl ?? null,
            verification: { status: google.verified === false ? "unverified" : "verified" },
          },
        ];
  return {
    id: input.subject,
    primary_email_address_id: input.primaryEmailId,
    email_addresses: input.emailAddresses.map((entry) => ({
      ...entry,
      verification: { ...entry.verification },
    })),
    external_accounts: externalAccounts,
  };
}

type EmailStoreState = {
  sessionName: string;
  subject: string;
  isUnavailable: () => boolean;
  emailOperations: string[];
  profile: FixtureUserProfile | undefined;
  emailCounter: number;
  primaryEmailId: string | null;
  emailAddresses: FixtureEmailRecord[];
  /** The addresses a code was sent to. The provider checks a code only against the verification that sent it. */
  codesSent: Set<string>;
};

const findEmail = (state: EmailStoreState, id: string) => state.emailAddresses.find((entry) => entry.id === id);

function createEmail(state: EmailStoreState, userId: string, emailAddress: string) {
  if (userId !== state.subject || state.isUnavailable()) {
    return Promise.resolve({ ok: false as const, reason: "unavailable" as const });
  }
  const normalized = emailAddress.trim().toLowerCase();
  if (state.emailAddresses.some((entry) => entry.email_address.toLowerCase() === normalized)) {
    return Promise.resolve({ ok: false as const, reason: "rejected" as const });
  }
  state.emailCounter += 1;
  const id = `idn_${state.sessionName}_email_${state.emailCounter}`;
  state.emailAddresses.push({ id, email_address: normalized, verification: { status: "unverified" } });
  state.emailOperations.push(`create:${normalized}`);
  return Promise.resolve({ ok: true as const, id });
}

function prepareVerification(state: EmailStoreState, emailAddressId: string) {
  const entry = findEmail(state, emailAddressId);
  if (entry === undefined || state.isUnavailable()) {
    return Promise.resolve({ ok: false as const, reason: "unavailable" as const });
  }
  state.emailOperations.push(`prepare:${entry.email_address}`);
  state.codesSent.add(entry.id);
  return Promise.resolve({ ok: true as const });
}

function attemptVerification(state: EmailStoreState, emailAddressId: string, code: string) {
  const entry = findEmail(state, emailAddressId);
  if (entry === undefined || state.isUnavailable()) return Promise.resolve("unavailable" as const);
  state.emailOperations.push(`attempt:${entry.email_address}`);
  if (!state.codesSent.has(entry.id)) return Promise.resolve("expired" as const);
  if (code === fixtureEmailChangeCodes.expired) return Promise.resolve("expired" as const);
  if (code !== fixtureEmailChangeCodes.valid) return Promise.resolve("incorrect" as const);
  entry.verification = { status: "verified" };
  return Promise.resolve("verified" as const);
}

function updateEmail(state: EmailStoreState, emailAddressId: string, params: { primary: boolean }) {
  const entry = findEmail(state, emailAddressId);
  if (entry === undefined || state.isUnavailable() || entry.verification.status !== "verified") {
    return Promise.resolve(false);
  }
  if (params.primary) {
    state.primaryEmailId = entry.id;
    state.emailOperations.push(`primary:${entry.email_address}`);
  }
  return Promise.resolve(true);
}

function deleteEmail(state: EmailStoreState, emailAddressId: string) {
  const entry = findEmail(state, emailAddressId);
  if (entry === undefined || entry.id === state.primaryEmailId || state.isUnavailable()) {
    return Promise.resolve(false);
  }
  state.emailAddresses = state.emailAddresses.filter((item) => item.id !== emailAddressId);
  state.emailOperations.push(`delete:${entry.email_address}`);
  return Promise.resolve(true);
}

export type EmailProviderLike = {
  createEmailAddress: ReturnType<typeof createFixtureEmailStore>["createEmailAddress"];
  prepareEmailVerification: ReturnType<typeof createFixtureEmailStore>["prepareEmailVerification"];
  attemptEmailVerification: ReturnType<typeof createFixtureEmailStore>["attemptEmailVerification"];
  updateEmailAddress: ReturnType<typeof createFixtureEmailStore>["updateEmailAddress"];
  deleteEmailAddress: ReturnType<typeof createFixtureEmailStore>["deleteEmailAddress"];
};

export function combinedEmailHandlers(
  findUser: (id: string) => { provider: EmailProviderLike } | undefined,
  findEmailSession: (emailAddressId: string) => { provider: EmailProviderLike } | undefined,
) {
  return {
    async createEmailAddress(userId: string, emailAddress: string) {
      const session = findUser(userId);
      return session
        ? session.provider.createEmailAddress(userId, emailAddress)
        : { ok: false as const, reason: "unavailable" as const };
    },
    async prepareEmailVerification(emailAddressId: string) {
      const session = findEmailSession(emailAddressId);
      return session
        ? session.provider.prepareEmailVerification(emailAddressId)
        : { ok: false as const, reason: "unavailable" as const };
    },
    async attemptEmailVerification(emailAddressId: string, code: string) {
      const session = findEmailSession(emailAddressId);
      return session ? session.provider.attemptEmailVerification(emailAddressId, code) : "unavailable";
    },
    async updateEmailAddress(emailAddressId: string, params: { primary: boolean }) {
      const session = findEmailSession(emailAddressId);
      return session ? session.provider.updateEmailAddress(emailAddressId, params) : false;
    },
    async deleteEmailAddress(emailAddressId: string) {
      const session = findEmailSession(emailAddressId);
      return session ? session.provider.deleteEmailAddress(emailAddressId) : false;
    },
  };
}

export function createFixtureEmailStore(
  sessionName: string,
  subject: string,
  isUnavailable: () => boolean,
  initialProfile?: FixtureUserProfile,
) {
  const initial = initialFixtureEmails(subject, sessionName, initialProfile);
  const state: EmailStoreState = {
    sessionName,
    subject,
    isUnavailable,
    emailOperations: [],
    profile: initialProfile,
    emailCounter: 0,
    primaryEmailId: initial.primaryEmailId,
    emailAddresses: initial.emailAddresses,
    codesSent: new Set(),
  };
  return {
    emailOperations: state.emailOperations,
    setUserProfile(next: FixtureUserProfile | undefined) {
      state.profile = next;
      const updated = initialFixtureEmails(subject, sessionName, next);
      state.primaryEmailId = updated.primaryEmailId;
      state.emailAddresses = updated.emailAddresses;
    },
    buildUser: () => buildFixtureUser(state),
    createEmailAddress: (userId: string, emailAddress: string) => createEmail(state, userId, emailAddress),
    prepareEmailVerification: (emailAddressId: string) => prepareVerification(state, emailAddressId),
    attemptEmailVerification: (emailAddressId: string, code: string) =>
      attemptVerification(state, emailAddressId, code),
    updateEmailAddress: (emailAddressId: string, params: { primary: boolean }) =>
      updateEmail(state, emailAddressId, params),
    deleteEmailAddress: (emailAddressId: string) => deleteEmail(state, emailAddressId),
  };
}
