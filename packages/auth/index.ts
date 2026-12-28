export {
  createWorkspaceAuth,
  linkedMethodSchema,
  workspaceCookieAuthorization,
  workspaceSessionCookie,
  workspaceSessionTiming,
  type AccountDirectory,
  type AccountProfile,
  type CompleteEmailChangeResult,
  type LinkedMethod,
  type Principal,
  type ProviderSubject,
  type StaffMembershipCheck,
  type StartEmailChangeResult,
  type WorkspaceAuth,
  type WorkspaceSessionGrant,
  type WorkspaceSessionRenewGrant,
} from "./lib/workspace-session.ts";
export { createClerkSessionProvider, createClerkWorkspaceAuth } from "./lib/clerk.ts";
export {
  clerkWebhookSigningSecretSchema,
  parseClerkAccountEvent,
  verifyClerkWebhook,
} from "./lib/clerk-webhook.ts";
