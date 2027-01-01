import { describe, expect, it } from "vitest";
import { messages } from "../i18n/messages.js";
import { BUILD_CREDIT_COST, SENIOR_DEV_CREDIT_COST } from "../lib/credits.js";

const fields = (value: string) => (value.match(/\{\w+\}/g) ?? []).sort();

describe("metered build disclosure", () => {
  for (const [locale, catalog] of Object.entries(messages)) {
    it(`uses the current credit variables in ${locale}`, () => {
      expect(catalog).toBeDefined();
      const { home, pricing } = catalog!;
      expect(fields(home.buildReservation)).toEqual(["{cost}"]);
      expect(fields(home.planStudio)).toEqual(["{credits}"]);
      expect(fields(home.planEnterprise)).toEqual(["{credits}"]);
      expect(fields(pricing.howIntro)).toEqual(["{cost}"]);
      expect(fields(pricing.howFooter)).toEqual(["{seniorCost}"]);
      expect(fields(pricing.creditsNote)).toEqual([
        "{buildCost}",
        "{seniorCost}",
      ]);
      expect(fields(pricing.packCredits)).toEqual(["{n}"]);
      for (const text of [
        pricing.checkoutNoUrl,
        pricing.checkoutFailed,
        pricing.creditCheckoutFailed,
      ]) {
        expect(text.trim()).not.toBe("");
      }
    });
  }
  it("reserves one amount for the build and separates optional work", () => {
    const { home, pricing } = messages.en!;
    expect(
      home.buildReservation.replace("{cost}", String(BUILD_CREDIT_COST)),
    ).toContain(`reserves ${BUILD_CREDIT_COST} credits`);
    expect(pricing.howIntro).toContain("Phases are not billed separately");
    expect(
      pricing.howFooter.replace("{seniorCost}", String(SENIOR_DEV_CREDIT_COST)),
    ).toContain(`Senior Dev requires ${SENIOR_DEV_CREDIT_COST} credits`);
    expect([home.planStudio, home.planEnterprise].join(" ")).not.toMatch(
      /unlimited/i,
    );
  });
});
