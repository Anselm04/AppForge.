/**
 * Brand asset locations.
 *
 * The emblem, the alpine hero photograph and the product artwork are served
 * from cloud storage rather than bundled binaries, so a single module owns
 * every URL instead of each call site inlining one. Re-pointing a constant
 * here re-points the whole application.
 */

/** Official metallic gold and silver AppForge emblem (transparent PNG). */
export const LOGO_MARK_URL =
  "https://vibe.filesafe.space/1798592650975814551/attachments/4bce4bc0-41fc-47a9-81b9-2f7508248fb6.png";

/**
 * Official AppForge alpine background artwork: a panoramic New Zealand scene
 * with sunlit snow-capped peaks, luminous golden trails and a reflective
 * mountain lake.
 */
export const APPFORGE_ALPINE_BG_URL =
  "https://vibe.filesafe.space/1798592650975814551/attachments/5064008a-19a5-4816-b447-9384b382d526.png";

/**
 * Featured showcase artwork: floating metallic laptop, tablet and smartphone
 * with illuminated golden wireframes on midnight sapphire.
 */
export const APPFORGE_PRODUCT_CARD_URL =
  "https://vibe.filesafe.space/1798592650975814551/assets/783903f9-b06b-48e4-9309-55fcab725a98.png";

/**
 * Coordinated capability artwork (16:9 cinematic studio renders). Each render
 * belongs to the same visual family as the featured showcase above.
 */
export const CAPABILITY_GRAPHICS = {
  apps: "https://vibe.filesafe.space/1798592650975814551/assets/d38d045f-dc98-4996-a994-b36c5fab2bc4.png",
  games:
    "https://vibe.filesafe.space/1798592650975814551/assets/70e162b3-755b-4efa-9836-0e04c7b33273.png",
  tools:
    "https://vibe.filesafe.space/1798592650975814551/assets/dd82bf13-35a6-4acf-b557-64bd1117635a.png",
  software:
    "https://vibe.filesafe.space/1798592650975814551/assets/5caed518-d9c1-4faa-b40a-d56d1ab7cfcc.png",
  websites:
    "https://vibe.filesafe.space/1798592650975814551/assets/554460dd-4084-4fcf-96aa-ab56f58bd301.png",
  agents:
    "https://vibe.filesafe.space/1798592650975814551/assets/8eaa4ce1-191c-4b48-979e-d216b1f86ad0.png",
} as const;

/** Platform feature showcase graphics matching the TrillionAI Tech identity. */
export const PLATFORM_FEATURE_GRAPHICS = {
  multiAgent:
    "https://vibe.filesafe.space/1798592650975814551/assets/c9fb8825-8b38-4a31-94ff-85d27414dd46.png",
  browserVerification:
    "https://vibe.filesafe.space/1798592650975814551/assets/874d8ef0-edf2-49ec-b23c-d9a363b46c61.png",
  cloudExport:
    "https://vibe.filesafe.space/1798592650975814551/assets/41479855-0395-4131-9322-bcf18bcd9bef.png",
  databaseWizard:
    "https://vibe.filesafe.space/1798592650975814551/assets/9348249a-a71c-4544-98bd-4976f3b88f41.png",
  templates:
    "https://vibe.filesafe.space/1798592650975814551/assets/d688a2d0-27a3-4f32-a8f4-d712d5da9145.png",
  onboarding:
    "https://vibe.filesafe.space/1798592650975814551/assets/3c502118-dad5-4020-bcfb-b21ab0365bf1.png",
} as const;

/**
 * Artwork per platform feature id. Features without an entry keep their glyph,
 * so a card never renders an empty frame.
 */
export const FEATURE_GRAPHICS: Record<string, string> = {
  orchestrator: PLATFORM_FEATURE_GRAPHICS.multiAgent,
  "live-preview": PLATFORM_FEATURE_GRAPHICS.browserVerification,
  deploy: PLATFORM_FEATURE_GRAPHICS.cloudExport,
  "database-wizard": PLATFORM_FEATURE_GRAPHICS.databaseWizard,
  templates: PLATFORM_FEATURE_GRAPHICS.templates,
  "onboarding-assistant": PLATFORM_FEATURE_GRAPHICS.onboarding,
};
