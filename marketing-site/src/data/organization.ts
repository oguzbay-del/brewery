// Organization data for the home pages (EN and TR share one record).
// Only facts the site already states: the name, the site address and the logo.

export type OrganizationData = {
  "@type": "Organization";
  "@id": string;
  name: string;
  url: string;
  logo: string;
};

/** `siteRoot` is the site home (with the base path); the logo lives under brand/. */
export function buildOrganization(siteRoot: string | URL): OrganizationData {
  const root = new URL(siteRoot).href;
  return {
    "@type": "Organization",
    "@id": `${root}#organization`,
    name: "GRISTORA",
    url: root,
    logo: new URL("brand/gristora-logo.svg", root).href,
  };
}

/** Wrap a home page WebSite record and the Organization in one JSON-LD graph. */
export function buildHomeStructuredData(website: Record<string, unknown>, siteRoot: string | URL) {
  const organization = buildOrganization(siteRoot);
  return {
    "@context": "https://schema.org",
    "@graph": [{ ...website, publisher: { "@id": organization["@id"] } }, organization],
  };
}
