import { expect, test } from "vitest";
import {
  buildContactPageModel,
  CONTACT_UNCONFIGURED_MESSAGE,
  REPORT_CHECKLIST,
  resolveSupportEmail,
} from "./contact.ts";

test("validates safe support emails and rejects malformed or unsafe values", () => {
  expect(resolveSupportEmail("support@lectern.example")).toBe("support@lectern.example");
  expect(resolveSupportEmail("  support@lectern.example  ")).toBe("support@lectern.example");
  expect(resolveSupportEmail(undefined)).toBeNull();
  expect(resolveSupportEmail("")).toBeNull();
  expect(resolveSupportEmail("   ")).toBeNull();
  expect(resolveSupportEmail("not-an-email")).toBeNull();
  expect(resolveSupportEmail("mailto:support@lectern.example")).toBeNull();
  expect(resolveSupportEmail("support@lectern.example?subject=hi")).toBeNull();
  expect(resolveSupportEmail("support@lectern.example\nBcc:evil@example.com")).toBeNull();
  expect(resolveSupportEmail("support@lectern.example<script>")).toBeNull();
});

test("never fabricates a fake email or mailto link when supportEmail is unset", () => {
  const model = buildContactPageModel();
  expect(model.supportEmail).toBeNull();
  expect(model.supportMailto).toBeNull();
  expect(model.unconfiguredMessage).toBe(CONTACT_UNCONFIGURED_MESSAGE);
  expect(JSON.stringify(model)).not.toContain("mailto:");
});

test("returns a validated mailto link when supportEmail is configured", () => {
  const model = buildContactPageModel({ supportEmail: "  help@lectern.example  " });
  expect(model.supportEmail).toBe("help@lectern.example");
  expect(model.supportMailto).toBe("mailto:help@lectern.example");
  expect(model.unconfiguredMessage).toBeNull();
});

test("categorizes help links for account, plans/credits, and billing/cancellation with a report checklist", () => {
  const model = buildContactPageModel();
  expect(model.categories.map((category) => category.title)).toEqual([
    "Account & access",
    "Plans & credits",
    "Billing & cancellation",
  ]);
  expect(model.categories.flatMap((category) => category.links.map((link) => link.href))).toEqual([
    "/help",
    "/help/plans",
    "/help/credits",
    "/pricing",
    "/help/payments",
    "/help/cancelling",
  ]);
  expect(model.reportChecklistHeading).toBe("What to include in a report");
  expect(model.reportChecklist).toEqual(REPORT_CHECKLIST);
  expect(model.reportChecklist.length).toBeGreaterThanOrEqual(4);
});
