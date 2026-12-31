/**
 * The Quick improvements catalogue.
 *
 * Each entry pairs a short label with a complete, professionally written
 * engineering instruction. The label is what the customer scans; the
 * instruction is what AppForge actually receives, so it has to stand on its own
 * once it is appended to the brief.
 *
 * Selecting a suggestion only ever edits the customer's own text. It never
 * submits a build, never reserves credits and never overwrites existing input.
 */
export type QuickImprovement = {
  id: string;
  /** Short label shown on the row. */
  label: string;
  /** Full instruction appended to the brief. */
  instruction: string;
};

export const QUICK_IMPROVEMENTS: readonly QuickImprovement[] = [
  {
    id: "design",
    label: "Improve overall design",
    instruction:
      "Review the current interface and improve its visual hierarchy, typography, spacing, alignment, colour consistency and professional presentation. Preserve the existing brand identity, customer data and application functionality.",
  },
  {
    id: "mobile",
    label: "Improve mobile layout",
    instruction:
      "Review the current application across mobile screen sizes. Correct overflowing content, overlapping components, navigation problems, typography, spacing and touch controls. Preserve existing functionality and desktop layouts. Test the completed changes across supported mobile viewport sizes.",
  },
  {
    id: "hero",
    label: "Animate hero content",
    instruction:
      "Apply refined sequential entrance animations to the homepage headline, supporting description and primary action buttons. Maintain fast loading, readability and accessibility. Respect reduced-motion preferences and avoid layout movement.",
  },
  {
    id: "navigation",
    label: "Add sticky navigation",
    instruction:
      "Implement a compact responsive navigation header that remains accessible while scrolling. Preserve existing navigation destinations and ensure it does not obscure page content or interfere with mobile controls.",
  },
  {
    id: "speed",
    label: "Improve loading speed",
    instruction:
      "Identify measurable performance bottlenecks in the current project. Optimise unnecessary rendering, image delivery, asset loading and inefficient requests. Preserve functionality and report verified improvements using before-and-after measurements.",
  },
  {
    id: "accessibility",
    label: "Improve accessibility",
    instruction:
      "Audit the current interface for keyboard navigation, focus visibility, landmark structure, form labelling, colour contrast and screen-reader announcements. Correct every confirmed issue without changing the visual direction or removing existing functionality.",
  },
  {
    id: "cta",
    label: "Improve calls to action",
    instruction:
      "Review every call to action on the site. Make the primary action unmistakable on each screen, remove competing actions of equal weight, and ensure the wording states the outcome the visitor gets. Preserve existing destinations and tracking.",
  },
  {
    id: "faq",
    label: "Add frequently asked questions",
    instruction:
      "Add an accessible expandable FAQ section covering what the product does, how pricing and credits work, how to get support and how to cancel. Use real answers grounded in implemented functionality only, and do not invent guarantees.",
  },
  {
    id: "forms",
    label: "Improve data validation",
    instruction:
      "Review every form in the project. Add server-side validation for required fields, formats and ranges, return clear per-field error messages, and reject invalid input before it reaches the database. Preserve existing successful submissions.",
  },
  {
    id: "empty",
    label: "Add useful empty states",
    instruction:
      "Add helpful empty states to every list, table and dashboard panel that can render with no records. Explain what the area is for and offer the action that creates the first record. Preserve existing populated layouts.",
  },
  {
    id: "errors",
    label: "Improve error handling",
    instruction:
      "Review the application for unhandled failures. Add clear customer-facing messages for network, validation and server errors, log diagnostic detail without exposing sensitive information, and offer a safe retry path. Never report success when an operation failed.",
  },
  {
    id: "seo",
    label: "Improve SEO",
    instruction:
      "Improve search presentation for every public page: a unique descriptive title under sixty characters, a meta description under one hundred and sixty characters, one H1 per page, semantic landmarks, descriptive image alt text and canonical URLs. Do not change visible copy beyond what these require.",
  },
  {
    id: "security",
    label: "Review access controls",
    instruction:
      "Review authentication and authorisation across the project. Confirm every protected route and API requires a valid session, that records are scoped to their owner on the server, and that no permission decision is made in the browser. Report and fix each confirmed gap.",
  },
  {
    id: "tests",
    label: "Run regression tests",
    instruction:
      "Run the existing automated test suite and report the exact pass, fail and skip counts. Fix every reproducible failure at its root cause and add a regression test for each defect repaired. Do not delete or weaken a test to obtain a passing result.",
  },
] as const;
