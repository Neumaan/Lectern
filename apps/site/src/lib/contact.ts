import { APP_ROUTES } from "@acme/config";
import { z } from "zod";

const MAX_EMAIL_LENGTH = 254;
const UNSAFE_EMAIL_CHAR = /[\s<>'"\\?&#]/u;
const emailSchema = z
  .email()
  .max(MAX_EMAIL_LENGTH)
  .refine((value) => !UNSAFE_EMAIL_CHAR.test(value), "Email address contains unsupported characters.");

export type ContactInput = {
  readonly supportEmail?: string | undefined;
};

type ContactHelpLink = {
  readonly label: string;
  readonly href: string;
  readonly description: string;
};

type SupportCategory = {
  readonly key: "account-access" | "plans-credits" | "billing-cancellation";
  readonly title: string;
  readonly links: readonly ContactHelpLink[];
};

export type ContactPageModel = {
  readonly title: string;
  readonly intro: string;
  readonly supportEmail: string | null;
  readonly supportMailto: string | null;
  readonly unconfiguredMessage: string | null;
  readonly categories: readonly SupportCategory[];
  readonly reportChecklistHeading: string;
  readonly reportChecklist: readonly string[];
};

const SUPPORT_CATEGORIES: readonly SupportCategory[] = [
  {
    key: "account-access",
    title: "Account & access",
    links: [
      {
        label: "Help Center",
        href: APP_ROUTES.help,
        description: "Find guides for signing in, account access, and getting started.",
      },
    ],
  },
  {
    key: "plans-credits",
    title: "Plans & credits",
    links: [
      {
        label: "Plans",
        href: `${APP_ROUTES.help}/plans`,
        description: "How plans, billing intervals, subscription terms, and paid access work.",
      },
      {
        label: "Credits",
        href: `${APP_ROUTES.help}/credits`,
        description: "How credit grants, credit packs, estimates, and credit reservations work.",
      },
      {
        label: "Pricing",
        href: "/pricing",
        description: "Current plans, credit packs, and tax wording from the billing catalog.",
      },
    ],
  },
  {
    key: "billing-cancellation",
    title: "Billing & cancellation",
    links: [
      {
        label: "Payments",
        href: `${APP_ROUTES.help}/payments`,
        description: "Prices, taxes, failed renewals, and what happens during the grace period.",
      },
      {
        label: "Cancelling",
        href: `${APP_ROUTES.help}/cancelling`,
        description: "What remains available when paid access ends.",
      },
    ],
  },
];

export const REPORT_CHECKLIST: readonly string[] = [
  "The email address associated with your account",
  "The page URL or area where the issue occurred",
  "The date, time, and time zone when you saw the problem",
  "What you expected to happen and what happened instead",
  "Any exact error message shown on screen",
];

export const CONTACT_UNCONFIGURED_MESSAGE =
  "A support email address is not configured for this environment yet. Use the help guides below while support contact details are finalized.";

export function resolveSupportEmail(raw?: string): string | null {
  if (raw === undefined) return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  const parsed = emailSchema.safeParse(trimmed);
  return parsed.success ? parsed.data : null;
}

export function buildContactPageModel(input: ContactInput = {}): ContactPageModel {
  const supportEmail = resolveSupportEmail(input.supportEmail);
  return {
    title: "Contact support",
    intro:
      "Start with the guides below for quick answers, or reach support directly when an email address is configured.",
    supportEmail,
    supportMailto: supportEmail === null ? null : `mailto:${supportEmail}`,
    unconfiguredMessage: supportEmail === null ? CONTACT_UNCONFIGURED_MESSAGE : null,
    categories: SUPPORT_CATEGORIES,
    reportChecklistHeading: "What to include in a report",
    reportChecklist: REPORT_CHECKLIST,
  };
}
