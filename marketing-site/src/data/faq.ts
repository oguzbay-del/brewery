/**
 * English question and answer copy for the FAQ page (WP-24).
 *
 * The page markup and the FAQPage structured data both read this file. That keeps one
 * source, so the schema count can never drift from the visible question count.
 *
 * The Turkish copy is in `./faq.tr.ts`. It uses the same group ids and the same order.
 *
 * Owner decision 2026-12-30: D-03 is not used here. No new claim is added. The text is the
 * text that was already on the page.
 */

/** One question and its answer. */
export type FaqItem = {
  /** Question text. Used in the <summary> and in the schema "name". */
  question: string;
  /** Answer text. Used in the answer paragraph and in the schema "acceptedAnswer". */
  answer: string;
};

/** One titled group of questions. */
export type FaqGroup = {
  /** Stable id. Used for the section id and for the in-page anchor. */
  id: string;
  title: string;
  items: readonly FaqItem[];
};

/** The FAQ groups, in the order the page shows them. */
export const faqGroups: readonly FaqGroup[] = [
  {
    id: "getting-started",
    title: "Getting started",
    items: [
      {
        question: "What stage is GRISTORA at?",
        answer: "GRISTORA is in development. You can explore the planned features and see examples of brewing workflows on this site.",
      },
      {
        question: "How do the brewery and homebrewing plans differ?",
        answer: "Professional brewery teams are the primary commercial audience. Their planned workspace brings together production schedules, quality checks and batch records. Homebrewers are a distinct secondary audience, with a plan for one brewer to build recipes, record a brew day and review the results.",
      },
      {
        question: "What can I do in the plan preview?",
        answer: "Choose how you brew, the number of users and a billing period to see your plan summary. These choices do not create an account, start a trial or take a payment.",
      },
    ],
  },
  {
    id: "product-scope",
    title: "Product scope",
    items: [
      {
        question: "Does GRISTORA replace a brewery ERP?",
        answer: "No. GRISTORA is focused on brewing-related recipe, batch and production information. It is not a general ERP.",
      },
      {
        question: "Does it manage sales, orders, distribution or keg tracking?",
        answer: "No. Sales, customer orders, distribution and shipping, keg tracking at customer sites and keg deposits, CRM and accounting are outside the stated product scope.",
      },
    ],
  },
  {
    id: "technical-questions",
    title: "Technical questions",
    items: [
      {
        question: "Does GRISTORA offer APIs, webhooks and device integrations?",
        answer: "These capabilities are on the product roadmap, not currently available integrations. An open API and production-data webhooks are planned for Business mode. For Homebrewers, the roadmap includes read-only fermentation data from Tilt, iSpindel and RAPT devices, plus webhook input through compatible bridges. No public API, webhook or device integration is currently available.",
      },
      {
        question: "Where can I read about methods and units?",
        answer: "The Technical Principles page explains the approach to methods, units, measurements and validation.",
      },
    ],
  },
  {
    id: "your-ai-agent",
    title: "Your own AI agent",
    items: [
      {
        question: "Does GRISTORA have its own AI?",
        answer: "No. In the second release you will be able to connect your own assistant that supports MCP, and you will pay your own provider for it.",
      },
      {
        question: "Can the agent damage my recipe?",
        answer: "It will not be able to change a published recipe or delete anything. If you give it write permission, it will be able to add and edit drafts, add measurements and add or edit shopping list lines.",
      },
      {
        question: "Where does my data go?",
        answer: "The records the agent reads will go to your own AI provider, and that provider's terms will apply there. You will be able to remove the connection at any time. Removing it does not take back data that was already read.",
      },
    ],
  },
  {
    id: "commercial-information",
    title: "Commercial information",
    items: [
      {
        question: "What does GRISTORA cost? Is there a free plan or trial?",
        answer: "The pricing page describes separate Homebrewer and Professional Brewery plan structures, with a one-user Home plan and Business seats in groups of five up to 20. Proposed trial terms are three months for Home and one month for Brewery, but neither trial is active in this preview. Proposed billing discounts are shown for comparison only; final commercial terms and monetary prices are not approved. You can configure a plan without creating an account or making a payment.",
      },
    ],
  },
];

/** Values that the FAQPage schema needs from the page that builds it. */
export type FaqSchemaOptions = {
  /** The groups the page renders. The page must pass the same list that it prints, so the
   * schema can never describe a different set of questions, and a language can never emit the
   * copy of the other language. */
  groups: readonly FaqGroup[];
  /** Schema page name. */
  name: string;
  /** Schema page description. */
  description: string;
  /** Absolute canonical URL of the FAQ page. */
  url: string;
  /** Absolute URL of the site in this language. */
  siteUrl: string;
  /** BCP-47 code of the page language: "en" or "tr". */
  language: "en" | "tr";
};

/**
 * Build the FAQPage structured data from the groups that the page renders.
 *
 * The caller passes the list it prints, so the question count in the schema is the count of the
 * visible items and the schema language always matches the page language. Change the copy in
 * `faq.ts` (English) or `faq.tr.ts` (Turkish) only; never change one language inside the other.
 */
export function faqStructuredData(options: FaqSchemaOptions): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    name: options.name,
    description: options.description,
    url: options.url,
    inLanguage: options.language,
    isPartOf: { "@type": "WebSite", name: "GRISTORA", url: options.siteUrl },
    mainEntity: options.groups.flatMap((group) =>
      group.items.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: { "@type": "Answer", text: item.answer },
      })),
    ),
  };
}
