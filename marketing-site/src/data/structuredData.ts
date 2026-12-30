// JSON-LD builders for the marketing site.
// Every value comes from the data files that already exist. Missing values are
// left out, so the builders never add a claim.
import * as organizationModule from "./organization";

export const SITE_ORIGIN = "https://gristora.com";

// Only these platform names may appear in `operatingSystem`, and only when the
// data itself lists them. This list is a filter, never a source of facts.
export const SUPPORTED_PLATFORM_NAMES: readonly string[] = ["Web", "iOS", "iPadOS"];

const PLATFORM_KEYS = ["platforms", "supportedPlatforms", "operatingSystems", "clients", "devices"] as const;
const ORGANIZATION_NAME_KEYS = ["name", "title", "brand"];
const ORGANIZATION_EXPORT_HINTS = ["organization", "organisation", "org", "brand", "company"];

type Loose = Record<string, unknown>;

function asLoose(value: unknown): Loose | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  return value as unknown as Loose;
}

function pickString(source: Loose | undefined, keys: readonly string[]): string | undefined {
  if (source === undefined) return undefined;
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

function pickStringArray(source: Loose | undefined, keys: readonly string[]): string[] {
  if (source === undefined) return [];
  for (const key of keys) {
    const value = source[key];
    if (Array.isArray(value)) {
      const items = value.filter((item): item is string => typeof item === "string" && item.trim() !== "");
      if (items.length > 0) return items;
    }
  }
  return [];
}

function toAbsoluteUrl(value: string, origin: string): string {
  if (/^https?:\/\//i.test(value)) return value;
  return new URL(value, origin).toString();
}

// Reads the organization record from src/data/organization.ts.
// It only accepts an export that really holds an organization: a name is required.
function readOrganizationData(): Loose | undefined {
  const objects: Array<{ key: string; value: Loose }> = [];
  for (const [key, value] of Object.entries(organizationModule as Record<string, unknown>)) {
    const loose = asLoose(value);
    if (loose !== undefined) objects.push({ key, value: loose });
  }
  if (objects.length === 0) return undefined;
  const named = objects.filter((item) => pickString(item.value, ORGANIZATION_NAME_KEYS) !== undefined);
  const preferred = named.find((item) => ORGANIZATION_EXPORT_HINTS.includes(item.key.toLowerCase()));
  const chosen = preferred ?? named[0] ?? objects[0];
  return chosen?.value;
}

export interface OrganizationInput {
  url?: string | undefined;
  origin?: string | undefined;
}

export function organizationJsonLd(input: OrganizationInput = {}): Loose {
  const origin = input.origin ?? SITE_ORIGIN;
  const data = readOrganizationData();
  const homepage = pickString(data, ["url", "site", "siteUrl", "homepage", "canonical"]);
  const description = pickString(data, ["description", "summary", "tagline"]);
  const email = pickString(data, ["email", "contactEmail", "supportEmail"]);
  const logo = pickString(data, ["logo", "logoUrl", "logoPath"]);
  const sameAs = pickStringArray(data, ["sameAs", "social", "profiles", "links"]);

  const node: Loose = { "@context": "https://schema.org", "@type": "Organization" };
  const name = pickString(data, ORGANIZATION_NAME_KEYS);
  if (name !== undefined) node.name = name;
  if (description !== undefined) node.description = description;
  node.url = toAbsoluteUrl(input.url ?? homepage ?? "/", origin);
  if (logo !== undefined) node.logo = toAbsoluteUrl(logo, origin);
  if (email !== undefined) node.email = email;
  if (sameAs.length > 0) node.sameAs = sameAs.map((item) => toAbsoluteUrl(item, origin));
  return node;
}

/**
 * Returns only the platforms that the data already states. Anything unknown is
 * dropped, so an unsupported name can never reach the markup.
 */
export function platformsFromData(data: unknown): string[] {
  const node = asLoose(data);
  if (node === undefined) return [];
  const found = pickStringArray(node, PLATFORM_KEYS);
  const result: string[] = [];
  for (const raw of found) {
    const match = SUPPORTED_PLATFORM_NAMES.find(
      (name) => name.toLowerCase() === raw.trim().toLowerCase(),
    );
    if (match !== undefined && !result.includes(match)) result.push(match);
  }
  return result;
}

export interface SoftwareApplicationInput {
  name: string;
  description?: string | undefined;
  url?: string | undefined;
  origin?: string | undefined;
  platforms?: readonly string[] | undefined;
}

// No offers, no price, no rating. Those facts are not in the data yet.
export function softwareApplicationJsonLd(input: SoftwareApplicationInput): Loose {
  const origin = input.origin ?? SITE_ORIGIN;
  const organization = organizationJsonLd({ url: input.url, origin });
  const node: Loose = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: input.name,
    applicationCategory: "BusinessApplication",
  };
  if (input.description !== undefined) node.description = input.description;
  if (input.url !== undefined) node.url = toAbsoluteUrl(input.url, origin);
  const platforms = platformsFromData({ platforms: input.platforms ?? [] });
  if (platforms.length > 0) node.operatingSystem = platforms.join(", ");
  if (typeof organization.name === "string") {
    node.publisher = { "@type": "Organization", name: organization.name };
  }
  return node;
}

export interface FaqEntry {
  question: string;
  answer: string;
}

function stripMarkup(value: string): string {
  return value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

export function normalizeFaq(input: unknown): FaqEntry[] {
  const entries: FaqEntry[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    const node = asLoose(value);
    if (node === undefined) return;

    const question =
      pickString(node, ["question", "q", "title", "heading"]) ?? pickString(node, ["label"]);
    const rawAnswer = node.answer ?? node.a ?? node.body ?? node.text ?? node.summary;
    const answer =
      typeof rawAnswer === "string"
        ? stripMarkup(rawAnswer)
        : Array.isArray(rawAnswer)
          ? rawAnswer
              .filter((part): part is string => typeof part === "string")
              .map(stripMarkup)
              .join(" ")
              .trim()
          : undefined;

    if (question !== undefined && answer !== undefined && answer !== "") {
      entries.push({ question, answer });
      return;
    }
    for (const key of ["items", "questions", "entries", "faqs", "sections", "groups"]) {
      if (node[key] !== undefined) visit(node[key]);
    }
  };
  visit(input);
  return entries;
}

export function faqPageJsonLd(input: unknown): Loose | undefined {
  const entries = normalizeFaq(input);
  if (entries.length === 0) return undefined;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: entries.map((entry) => ({
      "@type": "Question",
      name: entry.question,
      acceptedAnswer: { "@type": "Answer", text: entry.answer },
    })),
  };
}

export interface BreadcrumbItem {
  name: string;
  url: string;
}

export function breadcrumbJsonLd(items: readonly BreadcrumbItem[], origin: string = SITE_ORIGIN): Loose {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: toAbsoluteUrl(item.url, origin),
    })),
  };
}
