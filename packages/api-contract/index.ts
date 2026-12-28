export {
  createPrivateAccountClient,
  privateAccountContract,
  privateRpcPrefix,
  type PrivateAccountClient,
} from "./lib/account-preferences.ts";
export {
  FORBIDDEN_ACTION_MESSAGE,
  FORBIDDEN_ORIGIN_MESSAGE,
  INTERNAL_ERROR_MESSAGE,
  RATE_LIMITED_MESSAGE,
  RECORD_NOT_FOUND_MESSAGE,
  VALIDATION_ERROR_MESSAGE,
  WORKSPACE_SETTINGS_ERROR_MESSAGE,
  WORKSPACE_SETTINGS_FALLBACK_MESSAGE,
  WORKSPACE_SETTINGS_UNAVAILABLE_MESSAGE,
  contractErrors,
  publicErrorCodeSchema,
  publicErrorPayloadSchema,
  publicFieldIssueSchema,
  resolveWorkspaceSettingsError,
  serviceErrorCodeSchema,
  serviceErrorPayloadSchema,
  type PublicErrorCode,
  type PublicErrorPayload,
  type PublicFieldIssue,
  type SafeUiError,
  type ServiceErrorCode,
  type ServiceErrorPayload,
} from "./lib/errors.ts";
export {
  configAuditRecordSchema,
  configCommandOutcomeSchema,
  configHistoryResponseSchema,
  configPublishRequestSchema,
  configRepairDeliveryRequestSchema,
  configRepairOutcomeSchema,
  configReviewRequestSchema,
  configReviewResponseSchema,
  configRollbackRequestSchema,
  configVersionRecordSchema,
  operatorConfigContract,
  serviceContractErrors,
} from "./lib/config-contract.ts";
export { generateInternalOpenApiDocument, generateOpenApiDocument } from "./lib/openapi.ts";
export { contract, workspaceRpcMethods, type ApiContract } from "./lib/workspace.ts";
export { createApiClient, type ApiClient, type ApiClientOptions } from "./lib/workspace-client.ts";
export {
  privateAccessErrors,
  privateAuthorizationErrorSchema,
  privateSessionExchangePath,
  privateSessionGrantSchema,
  privateSessionPath,
  privateSessionRenewGrantSchema,
  privateSessionRenewPath,
  privateSessionRevokeAllPath,
  privateSessionRevokePath,
} from "./lib/private-session.ts";
