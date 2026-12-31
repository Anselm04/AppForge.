/**
 * The starter template catalogue shown under the hero build window.
 *
 * Each entry pairs a short name with a complete, professionally written brief.
 * Selecting a template only ever appends that brief to the customer's own
 * editable text, exactly like the Quick improvements row.
 */
export type StarterTemplate = {
  id: string;
  name: string;
  brief: string;
  /** Inline glyph so the card needs no image asset or network request. */
  glyph: string;
};

export const STARTER_TEMPLATES: readonly StarterTemplate[] = [
  {
    id: "business",
    name: "Business website",
    brief:
      "Build a responsive business website with a homepage, a services section, an about section, opening hours, a contact form and a private staff inbox for enquiries. Save valid enquiries privately and let an authorised staff member view them.",
    glyph: "🏢",
  },
  {
    id: "store",
    name: "Online store",
    brief:
      "Build an online store with a product catalogue, search and filtering, product variations, a shopping cart and checkout. Include an administration area for products, stock levels and orders.",
    glyph: "🛍️",
  },
  {
    id: "booking",
    name: "Booking app",
    brief:
      "Build a booking application where customers choose a service, pick an available time slot and confirm an appointment. Prevent two customers from booking the same slot, allow cancellation and rescheduling, and include a staff dashboard.",
    glyph: "📅",
  },
  {
    id: "dashboard",
    name: "Management dashboard",
    brief:
      "Build business management software with customers, invoices, inventory and reporting. Include search, a monthly revenue summary, role-based staff permissions and persistent data.",
    glyph: "📊",
  },
  {
    id: "portfolio",
    name: "Portfolio site",
    brief:
      "Build a portfolio website with a project gallery, individual project pages, an about section and a contact form. Keep the layout fast, accessible and responsive on phones, tablets and desktop.",
    glyph: "🎨",
  },
  {
    id: "assistant",
    name: "AI assistant",
    brief:
      "Build an AI customer support assistant that answers questions from an approved business knowledge base, keeps conversation context, and escalates unresolved enquiries to a person.",
    glyph: "🤖",
  },
] as const;
