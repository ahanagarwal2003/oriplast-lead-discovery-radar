// Apollo — person-level contact discovery, used ONLY when a lead has
// verified score >= minScoreForApollo (default 80) and Clay did not find
// enough decision-makers. Searches are restricted to the spec's personas.

import { apiKeyFor, isMocked } from "@/lib/env";
import { APOLLO_TARGET_TITLES } from "@/lib/constants";
import { callJsonApi, logConnectorCall, notConfigured, type ConnectorResult } from "./connectorBase";
import { mockApolloContacts } from "./mocks";

export interface ApolloPerson {
  name: string;
  title?: string;
  email?: string;
  emailStatus?: string;
  phone?: string | null;
  linkedinUrl?: string | null;
}

interface ApolloApiResponse {
  people?: {
    name?: string;
    first_name?: string;
    last_name?: string;
    title?: string;
    email?: string;
    email_status?: string;
    phone_numbers?: { sanitized_number?: string }[];
    linkedin_url?: string;
  }[];
}

export async function apolloFindPeople(params: {
  companyName: string;
  domain?: string;
}): Promise<ConnectorResult<ApolloPerson[]>> {
  if (isMocked("APOLLO")) {
    const data = mockApolloContacts(params.companyName);
    await logConnectorCall({
      tool: "APOLLO",
      action: "people_search",
      requestSummary: `${params.companyName} (${params.domain ?? "no domain"})`,
      success: true,
      mock: true,
    });
    const people: ApolloPerson[] = data.people.map((p) => ({
      name: p.name,
      title: p.title,
      email: p.email,
      emailStatus: p.email_status,
      phone: p.phone,
      linkedinUrl: p.linkedin_url,
    }));
    return { ok: true, data: people, mock: true };
  }

  const key = apiKeyFor("APOLLO");
  if (!key) return notConfigured("APOLLO");

  const res = await callJsonApi<ApolloApiResponse>({
    tool: "APOLLO",
    action: "people_search",
    url: "https://api.apollo.io/api/v1/mixed_people/api_search",
    headers: { "x-api-key": key },
    body: {
      q_organization_name: params.companyName,
      ...(params.domain ? { q_organization_domains_list: [params.domain] } : {}),
      person_titles: APOLLO_TARGET_TITLES,
      page: 1,
      per_page: 10,
    },
    requestSummary: `${params.companyName} (${params.domain ?? "no domain"})`,
  });
  if (!res.ok) return res;

  const people: ApolloPerson[] = (res.data.people ?? []).map((p) => ({
    name: p.name ?? [p.first_name, p.last_name].filter(Boolean).join(" ") ?? "(unknown)",
    title: p.title,
    email: p.email,
    emailStatus: p.email_status,
    phone: p.phone_numbers?.[0]?.sanitized_number ?? null,
    linkedinUrl: p.linkedin_url ?? null,
  }));
  return { ok: true, data: people, mock: false };
}
