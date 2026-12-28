import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { captureOutput } from "./staging-fixture.ts";
import { printWizardFact, wizardFact } from "./wizard-facts.ts";

test("supplies the Neon role names and the Google return path from their owning packages", () => {
  expect([wizardFact("appRole"), wizardFact("migratorRole"), wizardFact("googleCallbackPath")]).toEqual([
    "slides_app",
    "slides_migrator",
    "/sign-in/google",
  ]);
  expect(() => wizardFact("tenantId")).toThrow("Unknown wizard fact: tenantId");
});

test("the wizard prints role names and the return path from the facts instead of repeating them", () => {
  const wizard = readFileSync(new URL("provision-wizard.sh", import.meta.url), "utf8");
  expect(wizard).not.toMatch(/slides_app|slides_migrator|\/sign-in\/google/u);
  for (const name of ["appRole", "migratorRole", "googleCallbackPath"])
    expect(wizard).toContain(`$(fact ${name})`);
});

test("prints the named fact without a newline and refuses a missing name", () => {
  const { out: printed } = captureOutput();
  printWizardFact(["migratorRole"]);
  expect(printed).toEqual(["slides_migrator"]);
  expect(() => printWizardFact([])).toThrow("Unknown wizard fact: ");
  expect(printed).toEqual(["slides_migrator"]);
});
