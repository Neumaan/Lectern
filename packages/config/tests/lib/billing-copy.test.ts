import { expect, test } from "vitest";
import {
  copyOverridesSchema,
  defaultPublicContent,
  formatCopy,
  mergePublicContent,
  publicCopySchema,
} from "../../index.ts";

test("default billing copy parses cleanly and contains required placeholder tokens", () => {
  const parsed = publicCopySchema.parse(defaultPublicContent.copy);
  expect(parsed.billingHeading).toBe("Billing");
  expect(parsed.billingBuyLabel).toBe("Choose {plan} ({interval})");
  expect(parsed.billingIntervalLabel).toBe("Every {months} months");
  expect(parsed.billingUpgradeSuccessMessage).toBe(
    "Upgrade complete. You now have {credits} credits available. Next renewal: {date}.",
  );
  expect(parsed.billingAnnualUpgradeBelowMinimumBody).toContain("{date}");
  expect(parsed.billingRenewalChangeDroppedBody).toContain("{plan}");
  expect(parsed.billingRenewalChangeDroppedBody).toContain("{interval}");
  expect(parsed.billingCreditsRemainingOfTotal).toBe("{remaining} of {total}");
});

test("formatCopy renders billing copy templates and throws when a value is missing", () => {
  const { copy } = defaultPublicContent;
  expect(formatCopy(copy.billingBuyLabel, { plan: "Starter", interval: "Monthly" })).toBe(
    "Choose Starter (Monthly)",
  );
  expect(formatCopy(copy.billingCreditsActionEstimateCharge, { estimate: 12, charge: 10 })).toBe(
    "Estimate: 12, final charge: 10",
  );
  expect(formatCopy(copy.billingInvoicesDownloadAriaLabel, { item: "Pro plan", date: "Feb 1, 2027" })).toBe(
    "Download PDF invoice for Pro plan on Feb 1, 2027",
  );
  expect(() => formatCopy(copy.billingBuyLabel, { plan: "Starter" })).toThrow(RangeError);
});

test("billing copy overrides enforce required placeholders and disallow unknown tokens", () => {
  const valid = copyOverridesSchema.safeParse({
    billingBuyLabel: "Start {plan} for {interval}",
    billingPackExpiry: "Valid until {date}",
  });
  expect(valid.success).toBe(true);
  expect(mergePublicContent({ copy: { billingHeading: "Plans & billing" } }).copy.billingHeading).toBe(
    "Plans & billing",
  );
  expect(copyOverridesSchema.safeParse({ billingBuyLabel: "Start {plan}" }).success).toBe(false);
  expect(copyOverridesSchema.safeParse({ billingBuyLabel: "Start {plan} ({interval}) {extra}" }).success).toBe(
    false,
  );
  expect(copyOverridesSchema.safeParse({ billingMonthlyCredits: "Credits per month" }).success).toBe(false);
  expect(copyOverridesSchema.safeParse({ billingRenewsOnMessage: "Renews {date} with {plan}" }).success).toBe(
    false,
  );
});

test("billing copy overrides reject markup, blank text, and strings above max length", () => {
  expect(copyOverridesSchema.safeParse({ billingHeading: "<b>Billing</b>" }).success).toBe(false);
  expect(copyOverridesSchema.safeParse({ billingHeading: "   " }).success).toBe(false);
  expect(copyOverridesSchema.safeParse({ billingHeading: "x".repeat(81) }).success).toBe(false);
  expect(copyOverridesSchema.safeParse({ billingCancelAction: "x".repeat(61) }).success).toBe(false);
  expect(
    copyOverridesSchema.safeParse({
      billingRenewalChangeDroppedBody: `{plan} ({interval}) ${"a".repeat(285)}`,
    }).success,
  ).toBe(false);
  expect(copyOverridesSchema.safeParse({ billingHeading: "x".repeat(80) }).success).toBe(true);
});
