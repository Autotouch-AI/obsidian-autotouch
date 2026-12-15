import { App, Editor, Modal, Notice, Plugin, PluginSettingTab, Setting } from "obsidian";
import {
	checkAuth,
	DEFAULT_BASE_URL,
	formatLookupMarkdown,
	getLeadDisplayName,
	lookupLeadOrCompany,
	LookupResult,
	normalizeBaseUrl,
} from "./api";

export interface AutotouchSettings {
	apiKey: string;
	baseUrl: string;
	maxResults: number;
}

const DEFAULT_SETTINGS: AutotouchSettings = {
	apiKey: "",
	baseUrl: DEFAULT_BASE_URL,
	maxResults: 5,
};

class AutotouchLookupModal extends Modal {
	private query: string;
	private result: LookupResult;
	private onInsert?: (markdown: string) => void;

	constructor(
		app: App,
		query: string,
		result: LookupResult,
		onInsert?: (markdown: string) => void,
	) {
		super(app);
		this.query = query;
		this.result = result;
		this.onInsert = onInsert;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();

		contentEl.createEl("h2", { text: "Autotouch lookup" });
		contentEl.createEl("p", {
			text: `Query: ${this.query}`,
			cls: "autotouch-modal-query",
		});

		if (this.result.warnings.length > 0) {
			const warnSection = contentEl.createDiv({ cls: "autotouch-modal-section" });
			for (const warning of this.result.warnings) {
				warnSection.createDiv({ text: warning, cls: "autotouch-empty" });
			}
		}

		const leadsSection = contentEl.createDiv({ cls: "autotouch-modal-section" });
		leadsSection.createEl("h3", { text: `Leads (${this.result.leads.length})` });
		if (this.result.leads.length === 0) {
			leadsSection.createDiv({ text: "No matching leads.", cls: "autotouch-empty" });
		} else {
			for (const lead of this.result.leads) {
				const card = leadsSection.createDiv({ cls: "autotouch-record-card" });
				card.createDiv({
					text: getLeadDisplayName(lead),
					cls: "autotouch-record-title",
				});
				const metaParts: string[] = [];
				if (lead.title) metaParts.push(lead.title);
				if (lead.company_name) metaParts.push(lead.company_name);
				if (lead.email) metaParts.push(lead.email);
				const phone = lead.primary_phone || lead.phone_number;
				if (phone) metaParts.push(phone);
				if (lead.lead_status) metaParts.push(`Status: ${lead.lead_status}`);
				if (metaParts.length > 0) {
					card.createDiv({
						text: metaParts.join(" · "),
						cls: "autotouch-record-meta",
					});
				}
			}
		}

		const companiesSection = contentEl.createDiv({ cls: "autotouch-modal-section" });
		companiesSection.createEl("h3", {
			text: `Companies (${this.result.companies.length})`,
		});
		if (this.result.companies.length === 0) {
			companiesSection.createDiv({
				text: "No matching companies.",
				cls: "autotouch-empty",
			});
		} else {
			for (const company of this.result.companies) {
				const card = companiesSection.createDiv({ cls: "autotouch-record-card" });
				card.createDiv({
					text: company.name || company.domain || company.id || "Unnamed company",
					cls: "autotouch-record-title",
				});
				const metaParts: string[] = [];
				if (company.domain) metaParts.push(company.domain);
				if (company.industry) metaParts.push(company.industry);
				if (company.employee_count !== undefined && company.employee_count !== null) {
					metaParts.push(`${company.employee_count} employees`);
				}
				const location =
					company.location ||
					[company.city, company.state, company.country].filter(Boolean).join(", ");
				if (location) metaParts.push(location);
				if (metaParts.length > 0) {
					card.createDiv({
						text: metaParts.join(" · "),
						cls: "autotouch-record-meta",
					});
				}
			}
		}

		const actions = contentEl.createDiv({ cls: "autotouch-modal-actions" });
		if (
			this.onInsert &&
			(this.result.leads.length > 0 || this.result.companies.length > 0)
		) {
			const insertBtn = actions.createEl("button", {
				text: "Insert summary into note",
				cls: "mod-cta",
			});
			insertBtn.addEventListener("click", () => {
				if (this.onInsert) {
					this.onInsert(formatLookupMarkdown(this.query, this.result));
				}
				this.close();
			});
		}

		const closeBtn = actions.createEl("button", { text: "Close" });
		closeBtn.addEventListener("click", () => this.close());
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

class AutotouchSettingTab extends PluginSettingTab {
	plugin: AutotouchPlugin;

	constructor(app: App, plugin: AutotouchPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl).setName("Connection").setHeading();

		new Setting(containerEl)
			.setName("API key")
			.setDesc(
				"Developer API key from Autotouch (Settings -> Developer API Keys). Stored locally in your vault plugin data.",
			)
			.addText((text) => {
				text.inputEl.type = "password";
				text.setPlaceholder("Enter your Autotouch API key")
					.setValue(this.plugin.settings.apiKey)
					.onChange(async (value) => {
						this.plugin.settings.apiKey = value.trim();
						await this.plugin.saveSettings();
					});
			});

		new Setting(containerEl)
			.setName("Base URL")
			.setDesc("Autotouch REST API base URL.")
			.addText((text) => {
				text.setPlaceholder(DEFAULT_BASE_URL)
					.setValue(this.plugin.settings.baseUrl)
					.onChange(async (value) => {
						this.plugin.settings.baseUrl = normalizeBaseUrl(value);
						await this.plugin.saveSettings();
					});
			});

		new Setting(containerEl)
			.setName("Maximum results per lookup")
			.setDesc("Maximum number of leads and companies returned per search (1-25).")
			.addText((text) => {
				text.setPlaceholder("5")
					.setValue(String(this.plugin.settings.maxResults))
					.onChange(async (value) => {
						const parsed = Number.parseInt(value, 10);
						if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 25) {
							this.plugin.settings.maxResults = parsed;
							await this.plugin.saveSettings();
						}
					});
			});

		new Setting(containerEl)
			.setName("Verify API connection")
			.setDesc("Check your configured API key against GET /auth/check.")
			.addButton((button) => {
				button.setButtonText("Test connection").onClick(async () => {
					await this.plugin.verifyApiConnection();
				});
			});
	}
}

export default class AutotouchPlugin extends Plugin {
	settings: AutotouchSettings = { ...DEFAULT_SETTINGS };

	async onload(): Promise<void> {
		await this.loadSettings();

		this.addCommand({
			id: "verify-api-connection",
			name: "Verify API connection",
			callback: async () => {
				await this.verifyApiConnection();
			},
		});

		this.addCommand({
			id: "search-lead-company-selection",
			name: "Search lead / company from selection",
			editorCallback: async (editor: Editor) => {
				await this.searchSelection(editor);
			},
		});

		this.addSettingTab(new AutotouchSettingTab(this.app, this));
	}

	async loadSettings(): Promise<void> {
		const loaded = (await this.loadData()) as Partial<AutotouchSettings> | null;
		this.settings = {
			...DEFAULT_SETTINGS,
			...(loaded ?? {}),
		};
		this.settings.baseUrl = normalizeBaseUrl(this.settings.baseUrl);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	async verifyApiConnection(): Promise<void> {
		try {
			const info = await checkAuth(this.settings.baseUrl, this.settings.apiKey);
			const identity = info.email || info.user_id || "authenticated user";
			const keyLabel = info.api_key_name ? ` (${info.api_key_name})` : "";
			const scopeCount = Array.isArray(info.granted_scopes)
				? info.granted_scopes.length
				: 0;
			new Notice(
				`Autotouch connected as ${identity}${keyLabel}. Scopes: ${scopeCount}.`,
				6000,
			);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			new Notice(`Autotouch connection failed: ${message}`, 8000);
		}
	}

	async searchSelection(editor: Editor): Promise<void> {
		let query = editor.getSelection().trim();
		if (!query) {
			const cursor = editor.getCursor();
			query = editor.getLine(cursor.line).trim();
		}
		if (!query) {
			new Notice("Select an email, domain, person name, or company name first.");
			return;
		}

		new Notice(`Searching Autotouch for "${query}"...`, 2500);

		try {
			const result = await lookupLeadOrCompany(
				this.settings.baseUrl,
				this.settings.apiKey,
				query,
				this.settings.maxResults,
			);

			const modal = new AutotouchLookupModal(
				this.app,
				query,
				result,
				(markdown: string) => {
					const selectionEnd = editor.getCursor("to");
					const prefix = selectionEnd.ch > 0 ? "\n\n" : "";
					editor.replaceRange(`${prefix}${markdown}`, selectionEnd);
					new Notice("Inserted Autotouch lookup summary.");
				},
			);
			modal.open();
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			new Notice(`Autotouch lookup failed: ${message}`, 8000);
		}
	}
}
