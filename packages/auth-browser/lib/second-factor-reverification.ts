import { providerError } from "./email-challenge.ts";

type Verification = {
  readonly status: string;
  readonly supportedSecondFactors: readonly { strategy: string }[] | null;
};

type BrowserSession = {
  startVerification(params: { level: "second_factor" }): Promise<Verification>;
  attemptSecondFactorVerification(params: { strategy: "totp"; code: string }): Promise<Verification>;
  getToken(params: { skipCache: true }): Promise<string | null>;
};

type SecondFactorProof =
  | { readonly kind: "verified"; readonly token: string }
  | { readonly kind: "incorrect" | "unavailable" };

export function createSecondFactorReverification(sessionFor: () => Promise<BrowserSession | undefined>) {
  return async function reverifySecondFactor(code: string): Promise<SecondFactorProof> {
    try {
      const session = await sessionFor();
      if (session === undefined) return { kind: "unavailable" };
      const challenge = await session.startVerification({ level: "second_factor" });
      if (
        challenge.status !== "needs_second_factor" ||
        !challenge.supportedSecondFactors?.some(({ strategy }) => strategy === "totp")
      ) {
        return { kind: "unavailable" };
      }
      const result = await session.attemptSecondFactorVerification({ strategy: "totp", code });
      if (result.status !== "complete") return { kind: "unavailable" };
      const token = await session.getToken({ skipCache: true });
      return token ? { kind: "verified", token } : { kind: "unavailable" };
    } catch (error) {
      return { kind: providerError(error) === "form_code_incorrect" ? "incorrect" : "unavailable" };
    }
  };
}
