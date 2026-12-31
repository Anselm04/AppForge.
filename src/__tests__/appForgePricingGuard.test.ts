import { createElement } from "react";
import { render, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { messages, en } from "../i18n/messages.js";
import { LocaleProvider } from "../i18n/LocaleContext.js";
import { LandingPage } from "../pages/LandingPage.js";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  assertAppForgePrice,
  MONTHLY_PLAN_USD_CENTS,
  TOPUP_USD_CENTS,
} from "../services/appForgePricePolicy.js";

const monthly = {
  active: true,
  currency: "usd",
  type: "recurring",
  unit_amount: 7900,
  recurring: { interval: "month", interval_count: 1 },
  livemode: true,
};
const credit = {
  active: true,
  currency: "usd",
  type: "one_time",
  unit_amount: 10000,
  recurring: null,
  livemode: true,
};

describe("AppForge margin-protective checkout terms", () => {
  it("only accepts exact published USD monthly subscription prices", () => {
    expect(() =>
      assertAppForgePrice(
        monthly,
        MONTHLY_PLAN_USD_CENTS.starter,
        "recurring",
        true,
      ),
    ).not.toThrow();
    for (const invalid of [
      { ...monthly, unit_amount: 1900 },
      { ...monthly, currency: "nzd" },
      { ...monthly, recurring: { interval: "year", interval_count: 1 } },
      { ...monthly, livemode: false },
      { ...monthly, active: false },
    ]) {
      expect(() =>
        assertAppForgePrice(invalid, 7900, "recurring", true),
      ).toThrow(/checkout paused/);
    }
  });

  it("enforces the approved owner prices for every self-service tier", () => {
    expect(MONTHLY_PLAN_USD_CENTS).toEqual({
      starter: 7900,
      builder: 19900,
      studio: 49900,
    });
    for (const amount of Object.values(MONTHLY_PLAN_USD_CENTS)) {
      expect(() =>
        assertAppForgePrice(
          { ...monthly, unit_amount: amount },
          amount,
          "recurring",
          true,
        ),
      ).not.toThrow();
    }
    expect(() =>
      assertAppForgePrice(
        { ...monthly, unit_amount: 4900 },
        MONTHLY_PLAN_USD_CENTS.starter,
        "recurring",
        true,
      ),
    ).toThrow(/checkout paused/);
  });

  it("prevents credit top-ups billed as subscriptions or discounted prices", () => {
    expect(() =>
      assertAppForgePrice(credit, TOPUP_USD_CENTS[50], "one_time", true),
    ).not.toThrow();
    for (const invalid of [
      { ...credit, unit_amount: 1000 },
      { ...credit, type: "recurring" },
    ]) {
      expect(() =>
        assertAppForgePrice(invalid, 10000, "one_time", true),
      ).toThrow(/checkout paused/);
    }
  });

  it("verifies the policy before creating any payment session", () => {
    const checkout = readFileSync(
      resolve(process.cwd(), "src/services/stripeCheckout.ts"),
      "utf8",
    );
    expect(checkout).toContain("stripe.prices.retrieve(priceId)");
    expect(checkout).toMatch(
      /assertAppForgePrice\(\s*price,\s*MONTHLY_PLAN_USD_CENTS\[tier\]/,
    );
    expect(checkout).toMatch(
      /assertAppForgePrice\(\s*price,\s*TOPUP_USD_CENTS\[credits\]/,
    );
    const policyIndex = checkout.indexOf("assertAppForgePrice");
    expect(policyIndex).toBeGreaterThanOrEqual(0);
    expect(policyIndex).toBeLessThan(
      checkout.indexOf("stripe.checkout.sessions.create"),
    );
  });

  it("warns customers that mid-cycle top-ups are a separate purchase", () => {
    const pricing = readFileSync(
      resolve(process.cwd(), "src/pages/Pricing.tsx"),
      "utf8",
    );
    // Check the text customers see, including locale lookup and interpolation.
    const { container } = render(
      createElement(LocaleProvider, {
        children: createElement(MemoryRouter, null, createElement(LandingPage)),
      }),
    );
    const landing = container.querySelector("section#pricing");
    expect(landing).toBeVisible();
    expect(pricing).toContain("before your next monthly subscription payment");
    expect(pricing).toContain("must separately purchase");
    expect(pricing).toContain("Top-ups are never automatic");
    if (!landing) throw new Error("Missing landing pricing section");
    const section = within(landing as HTMLElement);
    const warning = section.getByText(
      /before your next monthly subscription payment/,
    );
    expect(warning).toBeVisible();
    expect(warning).toHaveTextContent(
      "must buy extra top-up credits separately",
    );
    expect(section.getByText(/no automatic top-up payments/)).toBeVisible();
  });

  it("keeps translated usage limits and top-up units aligned with the pricing policy", () => {
    for (const [code, entry] of Object.entries(messages)) {
      const { pricing, home } = entry as Partial<typeof en>;
      expect(pricing?.packCredits.match(/\{n\}/g), code).toHaveLength(1);
      expect(pricing?.packCredits, code).not.toMatch(/[$€£]/);
      for (const key of ["starterF2", "builderF2", "studioF2"] as const) {
        expect(pricing?.[key].match(/\d+/g), code).toEqual(
          en.pricing[key].match(/\d+/g),
        );
      }
      for (const key of [
        "freeF1",
        "starterF1",
        "builderF1",
        "studioF1",
        "enterpriseF1",
      ] as const) {
        expect(pricing?.[key], code).not.toMatch(/\d/);
      }
      expect(home?.planStudio ?? en.home.planStudio, code).toContain(
        "{credits}",
      );
    }
  });

  it("blocks creation and redemption of new unlimited lifetime codes", () => {
    const admin = readFileSync(
      resolve(process.cwd(), "src/routers/admin.ts"),
      "utf8",
    );
    expect(admin).toContain("New unlimited lifetime codes are disabled");
    expect(admin).toContain(
      "Legacy lifetime codes require owner-assisted review",
    );
    const database = readFileSync(resolve(process.cwd(), "src/db.ts"), "utf8");
    expect(database).toContain(
      "Unlimited AppForge credit grants are owner-only",
    );
  });
});
