# Catalogue acceptance

The selector lists 130 locales. A selectable script does not prove a translated interface. Translation coverage uses the same nonblank and named-placeholder checks as the renderer. Invalid entries use the English source. The source key is the last resort.

Samoan and Swahili are partial. Navigation, sign-in, registration, common controls and mandatory pricing fields are covered. Fluent review, rendered layouts and end-to-end checkout remain outstanding. The cost ceilings are illustrative operating limits, not plan prices.

Run the repository tests with `npx --no-install vitest run src/__tests__/{translationFallback.test.ts,localeIntegration.test.tsx,appForgePricingGuard.test.ts}`. Every new catalogue must preserve the policy limits, quantity placeholder and separate top-up consent. Never loosen the margin guard to accept missing fields.
