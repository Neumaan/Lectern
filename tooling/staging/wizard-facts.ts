import { GOOGLE_SIGN_IN_CALLBACK_PATH } from "@acme/config";
import { localResetPolicy } from "@acme/db";

// Values the provisioning wizard shows the owner, read from the package that declares each one.
const facts = new Map([
  ["appRole", localResetPolicy.appRole],
  ["migratorRole", localResetPolicy.migratorRole],
  ["googleCallbackPath", GOOGLE_SIGN_IN_CALLBACK_PATH],
]);

export function wizardFact(name: string): string {
  const value = facts.get(name);
  if (value === undefined) throw new Error(`Unknown wizard fact: ${name}`);
  return value;
}

/** Prints the fact the first argument names, as the provisioning wizard reads it. */
export function printWizardFact(args: readonly string[]): void {
  process.stdout.write(wizardFact(args[0] ?? ""));
}

if (import.meta.main) printWizardFact(process.argv.slice(2));
