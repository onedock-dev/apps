export type TactileThemeMode = "light" | "dark";
export type TactileThemePreference = "system" | "light" | "dark";


/**
 * Shared base color tokens for both light and dark Tactile themes.
 * Keys map 1:1 to CSS custom properties in apps/web/src/client/tactile.css
 * (verified by a token parity test) and are exported here so the OAuth Connect
 * page, in-chat store, and seed apps can reuse the exact same palette.
 */
export const TACTILE_LIGHT_TOKENS = {
  "--t-table": "#E8E4DC",
  "--t-panel": "#F7F5F0",
  "--t-paper": "#FFFDF8",
  "--t-well": "#F1EEE7",
  "--t-tile": "#EFECE5",
  "--t-scene-card": "#FFFFFF",
  "--t-line": "#D8D2C5",
  "--t-line-strong": "#CFC9BC",
  "--t-dashed": "#C9C2B3",
  "--t-divider": "#ECE8DF",
  "--t-disclosure-border": "#BDB6A8",

  "--t-ink": "#22201C",
  "--t-ink-2": "#57524A",
  "--t-ink-nav": "#5C574D",
  "--t-ink-3": "#6B655B",
  "--t-ink-4": "#7A746A",
  "--t-ink-5": "#8A8478",
  "--t-ink-soft": "#3A3732",
  "--t-ink-soft-fg": "#FFFFFF",
  "--t-on-ink": "#F7F5F0",

  "--t-blue": "#3550E0",
  "--t-blue-key": "#2236A8",
  "--t-blue-busy": "#6E82EA",
  "--t-blue-text": "#3550E0",
  "--t-on-blue": "#FFFFFF",
  "--t-focus": "#3550E0",

  "--t-yellow": "#F2B544",
  "--t-yellow-key": "#B8811A",
  "--t-on-yellow": "#22201C",

  "--t-felt": "#2F4B40",
  "--t-felt-text": "#EAF2EC",
  "--t-felt-muted": "#C9D8CE",
  "--t-felt-seg": "#DCE7DF",

  "--t-ok-bg": "#DDF6E8",
  "--t-ok-fg": "#0E6B3E",
  "--t-ok-fg-deep": "#0E5C36",
  "--t-ok": "#1FAF68",
  "--t-on-ok": "#FFFFFF",
  "--t-live": "#45D98A",

  "--t-danger-bg": "#FFE3E3",
  "--t-danger-fg": "#B42323",
  "--t-remove": "#8A3A2E",

  "--t-warn-bg": "#FEF3C7",
  "--t-warn-fg": "#8A4600",
  "--t-warn-border": "#D97706",

  "--t-accent-soft": "#E3E8FF",
  "--t-eyebrow-tint-bg": "#D9E2FF",
  "--t-eyebrow-tint-fg": "#2236A8",

  "--t-check-wait": "#E2DDD2",
  "--t-check-run": "#F2B544",
  "--t-disabled-bg": "#CFC9BC",
  "--t-disabled-fg": "#57524A",
} as const;

export type TactileTokenName = keyof typeof TACTILE_LIGHT_TOKENS;

export const TACTILE_DARK_TOKENS: Record<TactileTokenName, string> = {
  "--t-table": "#15120F",
  "--t-panel": "#1E1B17",
  "--t-paper": "#28241E",
  "--t-well": "#171411",
  "--t-tile": "#332E27",
  "--t-scene-card": "#221E1A",
  "--t-line": "#433D35",
  "--t-line-strong": "#7A7063",
  "--t-dashed": "#7A7063",
  "--t-divider": "#3B352D",
  "--t-disclosure-border": "#6E6558",

  "--t-ink": "#F4EFE6",
  "--t-ink-2": "#CFC7BA",
  "--t-ink-nav": "#C7BFB2",
  "--t-ink-3": "#B0A799",
  "--t-ink-4": "#9C9385",
  "--t-ink-5": "#938A7C",
  "--t-ink-soft": "#D9D1C4",
  "--t-ink-soft-fg": "#1B1814",
  "--t-on-ink": "#1B1814",

  "--t-blue": "#455EE6",
  "--t-blue-key": "#2639A3",
  "--t-blue-busy": "#364AB5",
  "--t-blue-text": "#8FA4FF",
  "--t-on-blue": "#FFFFFF",
  "--t-focus": "#6B86FF",

  "--t-yellow": "#F2B544",
  "--t-yellow-key": "#9E6E14",
  "--t-on-yellow": "#1B160C",

  "--t-felt": "#213830",
  "--t-felt-text": "#EAF2EC",
  "--t-felt-muted": "#C2D3C8",
  "--t-felt-seg": "#DCE7DF",

  "--t-ok-bg": "#173325",
  "--t-ok-fg": "#6CE0A0",
  "--t-ok-fg-deep": "#80E8AE",
  "--t-ok": "#2CC97A",
  "--t-on-ok": "#0A2115",
  "--t-live": "#45D98A",

  "--t-danger-bg": "#3D1D1E",
  "--t-danger-fg": "#FF9494",
  "--t-remove": "#F09B8E",

  "--t-warn-bg": "#3A2B12",
  "--t-warn-fg": "#F5C15D",
  "--t-warn-border": "#C99330",

  "--t-accent-soft": "#1E284D",
  "--t-eyebrow-tint-bg": "#1E284D",
  "--t-eyebrow-tint-fg": "#B8C6FF",

  "--t-check-wait": "#3A342C",
  "--t-check-run": "#F2B544",
  "--t-disabled-bg": "#3A342C",
  "--t-disabled-fg": "#B8B0A2",
};

export interface TactileAppColorSet {
  color: string;
  keyColor: string;
  tint: string;
  ink: string;
  monogramColor?: string;
  monogramInk?: string;
}

export type TactilePreviewId =
  | "utm"
  | "ab"
  | "rice"
  | "copy"
  | "decision"
  | "bill"
  | "meeting"
  | "budget"
  | "loan"
  | "contrast"
  | "runway"
  | "ollama"
  | "radar"
  | "generic";

export interface TactileAppMeta extends TactileAppColorSet {
  slug: string;
  shortId: TactilePreviewId;
  title: string;
  shortTitle: string;
  benefit: string;
  outcome?: string;
  give?: string;
  get?: string;
  stageLabel?: string;
  dark: TactileAppColorSet;
  role: string;
  vertical: string;
}

export const TACTILE_APP_FALLBACK_STYLE = {
  color: "#57524A",
  keyColor: "#33302B",
  tint: "#ECE9E2",
  ink: "#3A3732",
  dark: {
    color: "#9A9081",
    monogramInk: "#1B1814",
    keyColor: "#14110E",
    tint: "#302C26",
    ink: "#D9D1C4",
  },
} as const;

export const TACTILE_APPS: Record<string, TactileAppMeta> = {
  "utm-studio": {
    slug: "utm-studio",
    shortId: "utm",
    title: "UTM & Campaign Link Studio",
    shortTitle: "Campaign Link Studio",
    benefit: "Clean campaign links for every channel.",
    outcome: "Label links so you know what worked",
    give: "A page link and campaign",
    get: "Tagged links to copy",
    stageLabel: "Example",
    color: "#3550E0",
    keyColor: "#2236A8",
    tint: "#E3E8FF",
    ink: "#2236A8",
    dark: {
      color: "#4E68F2",
      keyColor: "#1E2B66",
      tint: "#1C2447",
      ink: "#9BB0FF",
    },
    role: "MARKETING",
    vertical: "marketing",
  },
  "ab-calc": {
    slug: "ab-calc",
    shortId: "ab",
    title: "A/B Test Calculator",
    shortTitle: "A/B Test Calculator",
    benefit: "See how long your test needs to run.",
    outcome: "Know how long to run your A/B test",
    give: "Traffic and conversion rate",
    get: "Visitors and days needed",
    stageLabel: "Example",
    color: "#F26A3D",
    monogramColor: "#B8471E",
    keyColor: "#B8471E",
    tint: "#FFE9DE",
    ink: "#A6431C",
    dark: {
      color: "#F26A3D",
      monogramColor: "#B8471E",
      keyColor: "#8F3618",
      tint: "#3D2219",
      ink: "#FFA987",
    },
    role: "MARKETING",
    vertical: "marketing",
  },
  "rice-matrix": {
    slug: "rice-matrix",
    shortId: "rice",
    title: "RICE Feature Matrix",
    shortTitle: "RICE Feature Matrix",
    benefit: "Rank roadmap ideas visually.",
    outcome: "Decide which feature to build first",
    give: "Ideas and 4 estimates each",
    get: "A ranked list and chart",
    stageLabel: "Example",
    color: "#7A5CF0",
    keyColor: "#5338BF",
    tint: "#ECE6FF",
    ink: "#4F35B8",
    dark: {
      color: "#8C72F5",
      monogramColor: "#7A5CF0",
      keyColor: "#432F99",
      tint: "#282046",
      ink: "#C2B2FF",
    },
    role: "PRODUCT",
    vertical: "product",
  },
  "copy-diff": {
    slug: "copy-diff",
    shortId: "copy",
    title: "Compare Two Drafts",
    shortTitle: "Compare Two Drafts",
    benefit: "See what changed in an email, message, or document.",
    outcome: "See exactly what changed in your draft",
    give: "Two versions of your text",
    get: "Added and removed text, side by side",
    stageLabel: "Example",
    color: "#22201C",
    keyColor: "#000000",
    tint: "#ECE9E2",
    ink: "#3A3732",
    dark: {
      color: "#E6DFD3",
      monogramInk: "#1B1814",
      keyColor: "#14110E",
      tint: "#302C26",
      ink: "#E6DFD3",
    },
    role: "WRITING",
    vertical: "writing",
  },
  "decision-scorecard": {
    slug: "decision-scorecard",
    shortId: "decision",
    title: "Compare Any Choices",
    shortTitle: "Compare Any Choices",
    benefit: "Weigh your options and see which choice comes out ahead.",
    outcome: "See which choice wins and why",
    give: "2–6 choices and what matters to you",
    get: "A live ranked score you can tune",
    stageLabel: "Example",
    color: "#0E7490",
    keyColor: "#094E61",
    tint: "#DCF2F7",
    ink: "#0B566B",
    dark: {
      color: "#2BA2C2",
      monogramColor: "#0E7490",
      keyColor: "#0E5A70",
      tint: "#142F38",
      ink: "#8ADCF0",
    },
    role: "PRODUCT",
    vertical: "product",
  },
  "bill-split": {
    slug: "bill-split",
    shortId: "bill",
    title: "Split the Bill",
    shortTitle: "Split the Bill",
    benefit: "Tap who had each item and get exact penny-accurate totals.",
    outcome: "Split a group bill to the exact cent",
    give: "People, items, tax, and tip",
    get: "Who owes what, ready to copy",
    stageLabel: "Example",
    color: "#B45309",
    keyColor: "#78350F",
    tint: "#FEF3C7",
    ink: "#92400E",
    dark: {
      color: "#E08A1E",
      monogramColor: "#B45309",
      keyColor: "#78350F",
      tint: "#3B240E",
      ink: "#FCD34D",
    },
    role: "FINANCE",
    vertical: "finance",
  },
  "meeting-time-finder": {
    slug: "meeting-time-finder",
    shortId: "meeting",
    title: "Meeting Time Finder",
    shortTitle: "Meeting Time Finder",
    benefit: "Find a time that suits everyone, wherever they live.",
    outcome: "Find a meeting time that works for everyone",
    give: "2–6 cities and a date",
    get: "Best overlap slots and an invite line",
    stageLabel: "Example",
    color: "#4338CA",
    keyColor: "#312E81",
    tint: "#E0E7FF",
    ink: "#3730A3",
    dark: {
      color: "#818CF8",
      monogramColor: "#4338CA",
      keyColor: "#3730A3",
      tint: "#1E1B4B",
      ink: "#C7D2FE",
    },
    role: "PRODUCT",
    vertical: "product",
  },
  "budget-splitter": {
    slug: "budget-splitter",
    shortId: "budget",
    title: "Paycheck & Budget Splitter",
    shortTitle: "Budget Splitter",
    benefit: "Plan essentials, personal spending, and savings from one paycheck.",
    outcome: "See what is left over after your monthly plan",
    give: "Take-home pay and categories",
    get: "50/30/20 split, leftover, and goal ETA",
    stageLabel: "Example",
    color: "#0F766E",
    keyColor: "#115E59",
    tint: "#CCFBF1",
    ink: "#115E59",
    dark: {
      color: "#14B8A6",
      monogramColor: "#0F766E",
      keyColor: "#0F514C",
      tint: "#132F2D",
      ink: "#5EEAD4",
    },
    role: "FINANCE",
    vertical: "finance",
  },
  "loan-payoff": {
    slug: "loan-payoff",
    shortId: "loan",
    title: "Loan & Payoff Explorer",
    shortTitle: "Loan Payoff Explorer",
    benefit: "See how extra monthly payments or a lump sum shorten your loan.",
    outcome: "See months and interest saved by paying extra",
    give: "Balance, APR, and monthly payment",
    get: "Payoff timeline chart and savings",
    stageLabel: "Example",
    color: "#9D174D",
    keyColor: "#701A3C",
    tint: "#FCE7F3",
    ink: "#831843",
    dark: {
      color: "#F472B6",
      monogramColor: "#9D174D",
      keyColor: "#831843",
      tint: "#3B1427",
      ink: "#FBCFE8",
    },
    role: "FINANCE",
    vertical: "finance",
  },
  "contrast-lab": {
    slug: "contrast-lab",
    shortId: "contrast",
    title: "Brand Palette & Contrast Lab",
    shortTitle: "Contrast Lab",
    benefit: "Check your colors are easy to read.",
    outcome: "Check people can read your colors",
    give: "A text and background color",
    get: "Contrast score, pass or fail",
    stageLabel: "Example",
    color: "#E8467C",
    monogramColor: "#B32757",
    keyColor: "#B32757",
    tint: "#FFE3EC",
    ink: "#A11F4D",
    dark: {
      color: "#EC5A8C",
      monogramColor: "#B32757",
      keyColor: "#8C2046",
      tint: "#3F1D2C",
      ink: "#FF9DBF",
    },
    role: "DESIGN",
    vertical: "design",
  },
  "runway-sandbox": {
    slug: "runway-sandbox",
    shortId: "runway",
    title: "Runway & Burn Sandbox",
    shortTitle: "Runway Sandbox",
    benefit: "See how many months of cash you have.",
    outcome: "See when your cash runs out",
    give: "Cash, income and spend",
    get: "Months left and break-even",
    stageLabel: "Example",
    color: "#16A56A",
    monogramColor: "#0C7348",
    keyColor: "#0C7348",
    tint: "#DFF4E9",
    ink: "#0E6B3E",
    dark: {
      color: "#24B878",
      monogramColor: "#0C7348",
      keyColor: "#0E6B42",
      tint: "#183327",
      ink: "#74E3AC",
    },
    role: "FINANCE",
    vertical: "finance",
  },
  "mcp-ollama-deck": {
    slug: "mcp-ollama-deck",
    shortId: "ollama",
    title: "Ollama Control Deck",
    shortTitle: "Ollama Control Deck",
    benefit: "See which local models use your memory.",
    outcome: "Find which AI model is using your memory",
    give: "Your local Ollama models",
    get: "Memory use, load or unload",
    stageLabel: "Sample data only",
    color: "#57524A",
    keyColor: "#33302B",
    tint: "#ECE9E2",
    ink: "#3A3732",
    dark: {
      color: "#9A9081",
      monogramInk: "#1B1814",
      keyColor: "#14110E",
      tint: "#302C26",
      ink: "#D9D1C4",
    },
    role: "ENGINEERING",
    vertical: "engineering",
  },
  "mcp-agent-radar": {
    slug: "mcp-agent-radar",
    shortId: "radar",
    title: "Agent Radar",
    shortTitle: "Agent Radar",
    benefit: "Track active coding agents and token spend.",
    outcome: "Spot coding agents running out of room",
    give: "Your coding-agent sessions",
    get: "Context, cache and est. cost",
    stageLabel: "Sample data only",
    color: "#356364",
    keyColor: "#214849",
    tint: "#E0EEEB",
    ink: "#244D4F",
    dark: {
      color: "#477779",
      keyColor: "#25494B",
      tint: "#1E3032",
      ink: "#A9D4CF",
    },
    role: "ENGINEERING",
    vertical: "engineering",
  },
};

/**
 * Light and dark colors for a swatch offered on the submit page. Every swatch
 * matches one of the built-in apps, so submitted apps reuse those tuned sets.
 */
function getSwatchColors(
  accentColor: string | undefined
): (TactileAppColorSet & Pick<TactileAppMeta, "dark">) | null {
  const wanted = accentColor?.toUpperCase();
  const match = wanted
    ? Object.values(TACTILE_APPS).find((a) => a.color.toUpperCase() === wanted)
    : undefined;
  if (!match) return null;
  const { color, keyColor, tint, ink, monogramColor, monogramInk, dark } = match;
  return { color, keyColor, tint, ink, monogramColor, monogramInk, dark: { ...dark } };
}

export function getTactileAppMeta(
  slug: string,
  fallback?: {
    name?: string;
    taglinePlain?: string;
    primaryVertical?: string;
    accentColor?: string;
  }
): TactileAppMeta {
  if (Object.hasOwn(TACTILE_APPS, slug)) return TACTILE_APPS[slug]!;
  return {
    slug,
    shortId: "generic",
    title: fallback?.name ?? slug,
    shortTitle: fallback?.name ?? slug,
    benefit: fallback?.taglinePlain ?? "Interactive app for your chat.",
    stageLabel: "Community app",
    color: TACTILE_APP_FALLBACK_STYLE.color,
    keyColor: TACTILE_APP_FALLBACK_STYLE.keyColor,
    tint: TACTILE_APP_FALLBACK_STYLE.tint,
    ink: TACTILE_APP_FALLBACK_STYLE.ink,
    dark: { ...TACTILE_APP_FALLBACK_STYLE.dark },
    ...getSwatchColors(fallback?.accentColor),
    role: (fallback?.primaryVertical ?? "APP").toUpperCase(),
    vertical: fallback?.primaryVertical ?? "engineering",
  };
}

export interface TactileDeckMeta {
  stageTint: string;
  darkStageTint: string;
  interval: number;
  plainDescription: string;
  stepCopy: Record<string, { title: string; result: string }>;
}

export const TACTILE_DECKS: Record<string, TactileDeckMeta> = {
  "growth-launch-deck": {
    stageTint: "#D9E2FF",
    darkStageTint: "#1B2340",
    interval: 3600,
    plainDescription: "Links, headlines and test timing for your next launch.",
    stepCopy: {
      "utm-studio": {
        title: "Make a link for every channel",
        result: "3 links ready, all named the same way",
      },
      "copy-diff": {
        title: "Sharpen the headline",
        result: "Version B is shorter and easier to read",
      },
      "ab-calc": {
        title: "Know how long to test",
        result: "Run the test for about two weeks",
      },
    },
  },
  "solo-founder-deck": {
    stageTint: "#FFE3D2",
    darkStageTint: "#382118",
    interval: 4100,
    plainDescription: "Roadmap, brand colors and cash runway in one place.",
    stepCopy: {
      "rice-matrix": {
        title: "Rank what to build next",
        result: "Top 3 quick wins sorted by effort and impact",
      },
      "contrast-lab": {
        title: "Check your brand colors",
        result: "Every button and heading passes readability checks",
      },
      "runway-sandbox": {
        title: "See how many months of cash you have",
        result: "18 months of runway with two planned hires",
      },
    },
  },
  "pm-planning-deck": {
    stageTint: "#E6DDFB",
    darkStageTint: "#261E3D",
    interval: 4200,
    plainDescription: "Prioritize features, refine copy and check contrast.",
    stepCopy: {},
  },
  "founder-finance-deck": {
    stageTint: "#FFE3D2",
    darkStageTint: "#382118",
    interval: 4400,
    plainDescription: "Runway, roadmap scoring and launch links for founders.",
    stepCopy: {},
  },
  "local-ai-dev-deck": {
    stageTint: "#ECE9E2",
    darkStageTint: "#2A2621",
    interval: 4600,
    plainDescription: "Local model memory and coding agent spend in one view.",
    stepCopy: {
      "mcp-ollama-deck": {
        title: "Check local model memory",
        result: "Idle models unloaded, 14 GB freed",
      },
      "mcp-agent-radar": {
        title: "Spot busy coding agents",
        result: "3 live sessions tracked with context fill alerts",
      },
    },
  },
};

export function getTactileDeckMeta(slug: string): TactileDeckMeta {
  return (
    TACTILE_DECKS[slug] ?? {
      stageTint: "#E6DDFB",
      darkStageTint: "#261E3D",
      interval: 4200,
      plainDescription: "Apps that work together in one conversation.",
      stepCopy: {},
    }
  );
}

export const SUBMIT_COLOR_SWATCHES = [
  { name: "Blue", color: "#3550E0", tint: "#E3E8FF", darkTint: "#1C2447" },
  { name: "Orange", color: "#F26A3D", tint: "#FFE9DE", darkTint: "#3D2219" },
  { name: "Purple", color: "#7A5CF0", tint: "#ECE6FF", darkTint: "#282046" },
  { name: "Pink", color: "#E8467C", tint: "#FFE3EC", darkTint: "#3F1D2C" },
  { name: "Green", color: "#16A56A", tint: "#DFF4E9", darkTint: "#183327" },
  { name: "Black", color: "#22201C", tint: "#ECE9E2", darkTint: "#302C26" },
] as const;

export const ROLE_OPTIONS = [
  { id: "marketing", label: "Marketing" },
  { id: "product", label: "Product" },
  { id: "writing", label: "Writing" },
  { id: "design", label: "Design" },
  { id: "finance", label: "Finance" },
  { id: "engineering", label: "Engineering" },
] as const;

/** Apps anyone can use, most familiar first. */
export const EVERYDAY_APP_SLUGS: readonly string[] = [
  "bill-split",
  "decision-scorecard",
  "meeting-time-finder",
  "budget-splitter",
  "loan-payoff",
  "copy-diff",
];

export const EXPLORE_GROUP_TITLES = {
  everyday: "Everyday life",
  work: "For work",
  code: "For people who code",
  other: "From other developers",
} as const;

export interface AppGroup<T> {
  title: string;
  apps: T[];
}

/**
 * Groups apps into Explore’s plain-English sections. Third-party apps
 * (slugs not in TACTILE_APPS) go into the last group.
 */
export function groupTactileApps<
  T extends { slug: string; primaryVertical?: string; category?: string }
>(apps: readonly T[]): AppGroup<T>[] {
  const isFirstParty = (app: T) => Object.hasOwn(TACTILE_APPS, app.slug);
  const everyday = EVERYDAY_APP_SLUGS.flatMap(
    (slug) => apps.find((a) => a.slug === slug) ?? []
  );
  const firstPartyRest = apps.filter(
    (a) => isFirstParty(a) && !EVERYDAY_APP_SLUGS.includes(a.slug)
  );
  const other = apps.filter((a) => !isFirstParty(a));
  const isEngineering = (app: T) =>
    (app.primaryVertical ?? app.category ?? "").toLowerCase() === "engineering";

  return [
    { title: EXPLORE_GROUP_TITLES.everyday, apps: everyday },
    {
      title: EXPLORE_GROUP_TITLES.work,
      apps: firstPartyRest.filter((a) => !isEngineering(a)),
    },
    {
      title: EXPLORE_GROUP_TITLES.code,
      apps: firstPartyRest.filter((a) => isEngineering(a)),
    },
    { title: EXPLORE_GROUP_TITLES.other, apps: other },
  ].filter((group) => group.apps.length > 0);
}

export function tactileTokensToCssVars(
  tokens: Record<TactileTokenName, string>
): string {
  return Object.entries(tokens)
    .map(([key, value]) => `${key}: ${value};`)
    .join("\n      ");
}

export function buildTactileThemeVarsCss(options?: {
  includePrefersDark?: boolean;
}): string {
  const lightVars = tactileTokensToCssVars(TACTILE_LIGHT_TOKENS);
  const darkVars = tactileTokensToCssVars(TACTILE_DARK_TOKENS);
  const prefersDark = options?.includePrefersDark
    ? `\n    @media (prefers-color-scheme: dark) {\n      :root:not([data-theme="light"]) {\n      ${darkVars}\n      }\n    }`
    : "";
  return `:root {\n      ${lightVars}\n    }\n    [data-theme="dark"] {\n      ${darkVars}\n    }${prefersDark}`;
}
