import { requestUrl } from "obsidian";

export const DEFAULT_BASE_URL = "https://app.autotouch.ai/api";

export interface AuthCheckResponse {
	ok: boolean;
	auth_type?: string;
	user_id?: string;
	email?: string;
	organization_id?: string;
	api_key_id?: string;
	api_key_name?: string;
	granted_scopes?: string[];
	missing_sales_scopes?: string[];
}

export interface LeadRecord {
	id?: string;
	email?: string;
	first_name?: string;
	last_name?: string;
	full_name?: string;
	title?: string;
	company_name?: string;
	company_domain?: string;
	linkedin_url?: string;
	phone_number?: string;
	primary_phone?: string;
	location?: string;
	lead_status?: string;
}

export interface CompanyRecord {
	id?: string;
	name?: string;
	domain?: string;
	industry?: string;
	employee_count?: string | number | null;
	phone?: string;
	linkedin_url?: string;
	location?: string;
	city?: string;
	state?: string;
	country?: string;
}

export interface QueryLeadsResponse {
	leads: LeadRecord[];
	has_more: boolean;
	next_cursor?: string | null;
	total_count?: number | null;
}

export interface QueryCompaniesResponse {
	companies: CompanyRecord[];
	has_more: boolean;
	next_cursor?: string | null;
	total_count?: number | null;
	total?: number | null;
}

export interface LookupResult {
	leads: LeadRecord[];
	companies: CompanyRecord[];
	warnings: string[];
}

interface ApiErrorPayload {
	detail?: string;
	message?: string;
	error?: string;
}

export class AutotouchApiError extends Error {
	status: number;

	constructor(status: number, message: string) {
		super(message);
		this.name = "AutotouchApiError";
		this.status = status;
	}
}

export function normalizeBaseUrl(rawUrl: string): string {
	const trimmed = rawUrl.trim();
	const effective = trimmed.length > 0 ? trimmed : DEFAULT_BASE_URL;
	return effective.replace(/\/+$/, "");
}

function parseErrorMessage(status: number, json: unknown, text: string): string {
	if (json && typeof json === "object") {
		const payload = json as ApiErrorPayload;
		const detail = payload.detail || payload.message || payload.error;
		if (typeof detail === "string" && detail.trim().length > 0) {
			return `HTTP ${status}: ${detail.trim()}`;
		}
	}
	if (status === 401) {
		return "HTTP 401: Invalid or expired API key.";
	}
	if (status === 403) {
		return "HTTP 403: API key lacks the required scope for this endpoint.";
	}
	if (status === 429) {
		return "HTTP 429: Rate limit exceeded. Please retry shortly.";
	}
	const snippet = text.trim().slice(0, 200);
	return snippet.length > 0 ? `HTTP ${status}: ${snippet}` : `HTTP ${status}`;
}

async function apiRequest<T>(
	baseUrl: string,
	apiKey: string,
	path: string,
	method: "GET" | "POST",
	body?: Record<string, unknown>,
): Promise<T> {
	const cleanKey = apiKey.trim();
	if (!cleanKey) {
		throw new AutotouchApiError(0, "Configure your Autotouch API key in plugin settings first.");
	}

	const url = `${normalizeBaseUrl(baseUrl)}${path}`;
	const headers: Record<string, string> = {
		Authorization: `Bearer ${cleanKey}`,
		Accept: "application/json",
	};
	if (body !== undefined) {
		headers["Content-Type"] = "application/json";
	}

	const response = await requestUrl({
		url,
		method,
		headers,
		body: body !== undefined ? JSON.stringify(body) : undefined,
		throw: false,
	});

	let parsedJson: unknown = null;
	if (response.text) {
		try {
			parsedJson = JSON.parse(response.text);
		} catch {
			parsedJson = null;
		}
	}

	if (response.status < 200 || response.status >= 300) {
		throw new AutotouchApiError(
			response.status,
			parseErrorMessage(response.status, parsedJson, response.text || ""),
		);
	}

	return (parsedJson ?? {}) as T;
}

export async function checkAuth(baseUrl: string, apiKey: string): Promise<AuthCheckResponse> {
	return apiRequest<AuthCheckResponse>(baseUrl, apiKey, "/auth/check", "GET");
}

export async function queryLeads(
	baseUrl: string,
	apiKey: string,
	search: string,
	limit = 5,
): Promise<QueryLeadsResponse> {
	return apiRequest<QueryLeadsResponse>(baseUrl, apiKey, "/leads/query", "POST", {
		search,
		pagination: { limit },
		include_count: true,
	});
}

export async function queryCompanies(
	baseUrl: string,
	apiKey: string,
	search: string,
	limit = 5,
): Promise<QueryCompaniesResponse> {
	return apiRequest<QueryCompaniesResponse>(baseUrl, apiKey, "/companies/query", "POST", {
		search,
		limit,
	});
}

export async function lookupLeadOrCompany(
	baseUrl: string,
	apiKey: string,
	query: string,
	limit = 5,
): Promise<LookupResult> {
	const warnings: string[] = [];
	let leads: LeadRecord[] = [];
	let companies: CompanyRecord[] = [];

	const [leadsSettled, companiesSettled] = await Promise.allSettled([
		queryLeads(baseUrl, apiKey, query, limit),
		queryCompanies(baseUrl, apiKey, query, limit),
	]);

	if (leadsSettled.status === "fulfilled") {
		leads = Array.isArray(leadsSettled.value.leads) ? leadsSettled.value.leads : [];
	} else {
		const err = leadsSettled.reason;
		warnings.push(
			`Leads lookup failed: ${err instanceof Error ? err.message : String(err)}`,
		);
	}

	if (companiesSettled.status === "fulfilled") {
		companies = Array.isArray(companiesSettled.value.companies)
			? companiesSettled.value.companies
			: [];
	} else {
		const err = companiesSettled.reason;
		warnings.push(
			`Companies lookup failed: ${err instanceof Error ? err.message : String(err)}`,
		);
	}

	if (
		leadsSettled.status === "rejected" &&
		companiesSettled.status === "rejected"
	) {
		throw leadsSettled.reason instanceof Error
			? leadsSettled.reason
			: new Error(warnings.join(" | "));
	}

	return { leads, companies, warnings };
}

export function getLeadDisplayName(lead: LeadRecord): string {
	if (lead.full_name && lead.full_name.trim().length > 0) {
		return lead.full_name.trim();
	}
	const combined = [lead.first_name, lead.last_name]
		.filter((part): part is string => typeof part === "string" && part.trim().length > 0)
		.join(" ");
	if (combined.length > 0) {
		return combined;
	}
	return lead.email || lead.id || "Unnamed lead";
}

export function formatLookupMarkdown(query: string, result: LookupResult): string {
	const lines: string[] = [`### Autotouch lookup: ${query}`, ""];

	if (result.leads.length > 0) {
		lines.push("**Leads**");
		for (const lead of result.leads) {
			const name = getLeadDisplayName(lead);
			const details: string[] = [];
			if (lead.title) details.push(lead.title);
			if (lead.company_name) details.push(lead.company_name);
			if (lead.email) details.push(lead.email);
			const phone = lead.primary_phone || lead.phone_number;
			if (phone) details.push(phone);
			if (lead.lead_status) details.push(`status: ${lead.lead_status}`);
			const suffix = details.length > 0 ? ` — ${details.join(" | ")}` : "";
			lines.push(`- **${name}**${suffix}`);
		}
		lines.push("");
	}

	if (result.companies.length > 0) {
		lines.push("**Companies**");
		for (const company of result.companies) {
			const name = company.name || company.domain || company.id || "Unnamed company";
			const details: string[] = [];
			if (company.domain) details.push(company.domain);
			if (company.industry) details.push(company.industry);
			if (company.employee_count !== undefined && company.employee_count !== null) {
				details.push(`${company.employee_count} employees`);
			}
			const location =
				company.location ||
				[company.city, company.state, company.country].filter(Boolean).join(", ");
			if (location) details.push(location);
			const suffix = details.length > 0 ? ` — ${details.join(" | ")}` : "";
			lines.push(`- **${name}**${suffix}`);
		}
		lines.push("");
	}

	if (result.leads.length === 0 && result.companies.length === 0) {
		lines.push("_No matching leads or companies found._", "");
	}

	return lines.join("\n");
}
