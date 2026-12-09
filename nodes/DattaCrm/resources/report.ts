import {
	NodeOperationError,
	type IDataObject,
	type IExecuteFunctions,
	type INodeProperties,
} from 'n8n-workflow';
import { dattaCrmRequest } from '../shared/transport';
import {
	compact,
	parseJsonObject,
	requireText,
	runOperation,
	toDay,
	toStringArray,
	type ResourceExecutor,
} from '../shared/utils';

const REPORT = { resource: ['report'] };

type RequiredKind = 'text' | 'json';

/** A required query parameter that has its own field in the node. */
interface RequiredParameter {
	/** Name of the node field. */
	field: string;
	/** Name of the query parameter in the API. */
	param: string;
	label: string;
	kind: RequiredKind;
}

interface ReportSpec {
	/** Value of the operation option. */
	operation: string;
	name: string;
	description: string;
	/** Path after `/reports/`. */
	path: string;
	/** Needs a period (`de` and `ate`). */
	period?: boolean;
	required?: RequiredParameter[];
	/** Optional query parameters, shown in a "Filters" collection; the option name is the query name. */
	filters?: INodeProperties[];
	/** The required fields that are not dates. */
	fields?: INodeProperties[];
}

// ---------------------------------------------------------------------------------------------
// Shared option lists

const PLATFORMS = [
	{ name: 'Google', value: 'google' },
	{ name: 'LinkedIn', value: 'linkedin' },
	{ name: 'Meta', value: 'meta' },
	{ name: 'TikTok', value: 'tiktok' },
];

const LIST_HINT =
	'Names separated by commas. If a name has a comma, write a JSON array such as ["a, b","c"].';

const funnelFilter: INodeProperties = {
	displayName: 'Funnel',
	name: 'funil',
	type: 'string',
	default: '',
	description:
		'Name of a funnel of the account. Empty uses the default funnel of the screen (if there is one); "todos" shows the whole account. Sent as `funil`.',
};

const selectionFilters: INodeProperties[] = [
	{
		displayName: 'Ad Names',
		name: 'anuncios',
		type: 'string',
		default: '',
		description: `Only these ads, by exact name (up to 50). ${LIST_HINT} Sent as \`anuncios\`.`,
	},
	{
		displayName: 'Ad Set Names',
		name: 'conjuntos',
		type: 'string',
		default: '',
		description: `Only these ad sets (audiences), by exact name (up to 50). ${LIST_HINT} Sent as \`conjuntos\`.`,
	},
	{
		displayName: 'Campaign Names',
		name: 'campanhas',
		type: 'string',
		default: '',
		description: `Only these campaigns, by exact name (up to 50). ${LIST_HINT} Sent as \`campanhas\`.`,
	},
	funnelFilter,
	{
		displayName: 'Name Filter',
		name: 'nome',
		type: 'string',
		default: '',
		description:
			'Text (campaigns whose name contains it) or a JSON object such as {"texto":"black","operador":"contem","nivel":"campaign"}, as the name filter of the screen. Sent as `nome`.',
	},
];

const salesFilters: INodeProperties[] = [
	{
		displayName: 'Exclude Sale Tags',
		name: 'semTags',
		type: 'string',
		default: '',
		description: `Leave out the sales that have any of these sale tags. ${LIST_HINT} Sent as \`semTags\`.`,
	},
	{
		displayName: 'Gateway',
		name: 'gateway',
		type: 'string',
		default: '',
		placeholder: 'hotmart',
		description:
			'Only sales of this gateway, by the key saved in the sale (hotmart, kiwify, asaas, manual...)',
	},
	{
		displayName: 'Has Lead',
		name: 'comLead',
		type: 'options',
		options: [
			{ name: 'No (Sales Without a Lead)', value: 'false' },
			{ name: 'Yes (Sales With a Lead)', value: 'true' },
		],
		default: 'true',
		description: 'Whether the buyer was found in the CRM. Sent as `comLead`.',
	},
	{
		displayName: 'Has UTM',
		name: 'comUtm',
		type: 'options',
		options: [
			{ name: 'No (Sales Without UTM)', value: 'false' },
			{ name: 'Yes (Sales With UTM)', value: 'true' },
		],
		default: 'true',
		description: 'Whether the sale has an attributed UTM. Sent as `comUtm`.',
	},
	{
		displayName: 'Products',
		name: 'produtos',
		type: 'string',
		default: '',
		description: `Only sales of these products, by name. ${LIST_HINT} Sent as \`produtos\`.`,
	},
	{
		displayName: 'Sale Tags',
		name: 'tags',
		type: 'string',
		default: '',
		description: `Only sales that have at least one of these sale tags. ${LIST_HINT} Sent as \`tags\`.`,
	},
	{
		displayName: 'Status',
		name: 'status',
		type: 'options',
		options: [
			{ name: 'Paid', value: 'paid' },
			{ name: 'Refunded', value: 'refunded' },
		],
		default: 'paid',
		description: 'Paid sales only, or refunds only (refunds and chargebacks). Empty returns all.',
	},
	{
		displayName: 'Status (Exact)',
		name: 'situacao',
		type: 'options',
		options: [
			{ name: 'Abandoned', value: 'abandoned' },
			{ name: 'Canceled', value: 'canceled' },
			{ name: 'Chargeback', value: 'chargeback' },
			{ name: 'Other', value: 'other' },
			{ name: 'Paid', value: 'paid' },
			{ name: 'Pending', value: 'pending' },
			{ name: 'Refunded', value: 'refunded' },
		],
		default: 'paid',
		description:
			'Only sales with this exact status. Together with Status, both must agree. Sent as `situacao`.',
	},
];

const salesReportFilters: INodeProperties[] = [
	{
		displayName: 'Split By',
		name: 'por',
		type: 'options',
		options: [
			{ name: 'Gateway', value: 'gateway' },
			{ name: 'Product', value: 'product' },
			{ name: 'UTM Campaign', value: 'utm_campaign' },
			{ name: 'UTM Content', value: 'utm_content' },
			{ name: 'UTM Source', value: 'utm_source' },
		],
		default: 'product',
		description: 'Split the sales by this field. Empty returns the summary. Sent as `por`.',
	},
	...salesFilters,
];

const salesListFilters: INodeProperties[] = [
	...salesFilters,
	{
		displayName: 'Max Sales',
		name: 'limite',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 100, numberPrecision: 0 },
		default: 50,
		description:
			'How many sales to return, the most recent first (default 50, max 100). Sent as `limite`.',
	},
];

// ---------------------------------------------------------------------------------------------
// The reports. `getWeeklySummary` keeps its own fields and options (see below).

const specs: ReportSpec[] = [
	{
		operation: 'getPerformance',
		name: 'Get Performance',
		description:
			'Get the Performance screen: investment, sign-ups, sales, revenue and ratios, grouped by campaign, ad set, ad, day, week, month or weekday',
		path: 'performance',
		period: true,
		required: [{ field: 'performanceLevel', param: 'nivel', label: 'Group By', kind: 'text' }],
		fields: [
			{
				displayName: 'Group By',
				name: 'performanceLevel',
				type: 'options',
				required: true,
				options: [
					{ name: 'Ad', value: 'ad' },
					{ name: 'Ad Set', value: 'adset' },
					{ name: 'Campaign', value: 'campaign' },
					{ name: 'Day', value: 'day' },
					{ name: 'Month', value: 'month' },
					{ name: 'Total', value: 'total' },
					{ name: 'Week', value: 'week' },
					{ name: 'Weekday', value: 'weekday' },
				],
				default: 'campaign',
				description: 'How to group the rows. Sent as `nivel`.',
			},
		],
		filters: [
			{
				displayName: 'Compare With Previous Period',
				name: 'comparar',
				type: 'boolean',
				default: true,
				description:
					'Whether to add the previous period of the same length, with the percentage change of each indicator. Sent as `comparar`.',
			},
			{
				displayName: 'Order',
				name: 'ordem',
				type: 'options',
				options: [
					{ name: 'Ascending', value: 'asc' },
					{ name: 'Descending', value: 'desc' },
				],
				default: 'desc',
				description: 'Sort direction (descending by default). Sent as `ordem`.',
			},
			{
				displayName: 'Order By',
				name: 'ordenarPor',
				type: 'options',
				options: [
					{ name: 'CAC', value: 'cac' },
					{ name: 'CMQL', value: 'cmql' },
					{ name: 'CPC', value: 'cpc' },
					{ name: 'CPL', value: 'cpl' },
					{ name: 'CPM', value: 'cpm' },
					{ name: 'CSQL', value: 'csql' },
					{ name: 'CTR', value: 'ctr' },
					{ name: 'Frequency', value: 'frequency' },
					{ name: 'MQL', value: 'mql' },
					{ name: 'Revenue', value: 'revenue' },
					{ name: 'ROAS', value: 'roas' },
					{ name: 'Sales', value: 'sales' },
					{ name: 'Sign-Ups', value: 'signups' },
					{ name: 'Spend', value: 'spend' },
					{ name: 'SQL', value: 'sql' },
					{ name: 'Tracked Sales Rate', value: 'trackedSalesRate' },
				],
				default: 'spend',
				description: 'Indicator that sorts the rows (spend by default). Sent as `ordenarPor`.',
			},
			{
				displayName: 'Platform',
				name: 'plataforma',
				type: 'options',
				options: PLATFORMS,
				default: 'meta',
				description: 'Only this ad platform. Sent as `plataforma`.',
			},
			...selectionFilters,
		],
	},
	{
		operation: 'getPerformanceDetail',
		name: 'Get Performance Detail',
		description: 'Open one row of Performance into its ad sets, ads or sign-up pages',
		path: 'performance-detail',
		period: true,
		required: [
			{ field: 'performanceParent', param: 'pai', label: 'Parent Row', kind: 'json' },
			{ field: 'performanceChild', param: 'filho', label: 'Open', kind: 'text' },
		],
		fields: [
			{
				displayName: 'Parent Row',
				name: 'performanceParent',
				type: 'json',
				required: true,
				default: '{\n  "nivel": "campaign",\n  "nome": "Campaign name"\n}',
				description:
					'The Performance row to open, as returned by Get Performance (a JSON object, or plain text when the API accepts it). Sent as `pai`.',
			},
			{
				displayName: 'Open',
				name: 'performanceChild',
				type: 'options',
				required: true,
				options: [
					{ name: 'Ad Sets', value: 'adset' },
					{ name: 'Ads', value: 'ad' },
					{ name: 'Sign-Up Pages', value: 'page' },
				],
				default: 'adset',
				description: 'What to open inside the row. Sent as `filho`.',
			},
		],
		filters: selectionFilters,
	},
	{
		operation: 'getAudiences',
		name: 'Get Audiences',
		description: 'Get the Audiences section, grouped by a grouping of the account',
		path: 'audiences',
		period: true,
		required: [{ field: 'audienceGroup', param: 'por', label: 'Group By', kind: 'text' }],
		fields: [
			{
				displayName: 'Group By',
				name: 'audienceGroup',
				type: 'string',
				required: true,
				default: 'Plataforma',
				description:
					'NAME of a grouping of the Audiences section of the account ("Plataforma" and "Temperatura" exist by default; the account can create others, such as "País"). Sent as `por`.',
			},
		],
		filters: selectionFilters,
	},
	{
		operation: 'getContent',
		name: 'Get Content',
		description: 'Get the Content screen (creatives) grouped by campaign, ad set or ad',
		path: 'content',
		period: true,
		required: [{ field: 'contentLevel', param: 'nivel', label: 'Group By', kind: 'text' }],
		fields: [
			{
				displayName: 'Group By',
				name: 'contentLevel',
				type: 'options',
				required: true,
				options: [
					{ name: 'Ad', value: 'ad' },
					{ name: 'Ad Set', value: 'adset' },
					{ name: 'Campaign', value: 'campaign' },
					{ name: 'Total', value: 'total' },
				],
				default: 'ad',
				description: 'How to group the rows. Sent as `nivel`.',
			},
		],
		filters: [
			{
				displayName: 'Order',
				name: 'ordem',
				type: 'options',
				options: [
					{ name: 'Ascending', value: 'asc' },
					{ name: 'Descending', value: 'desc' },
				],
				default: 'desc',
				description: 'Sort direction (descending by default). Sent as `ordem`.',
			},
			...selectionFilters,
		],
	},
	{
		operation: 'getAdStatus',
		name: 'Get Ad Status',
		description: 'Get the state of the ad accounts, campaigns and ads',
		path: 'ad-status',
	},
	{
		operation: 'getAdItems',
		name: 'Get Ad Items',
		description: 'Search campaigns, ad sets and ads by name, or reread known ones by ID',
		path: 'ad-items',
		filters: [
			{
				displayName: 'Item IDs',
				name: 'ids',
				type: 'string',
				default: '',
				description:
					'Known items (from a previous search), to read their current state. Always combine with Platform and Level. Separated by commas, or a JSON array..',
			},
			{
				displayName: 'Level',
				name: 'nivel',
				type: 'options',
				options: [
					{ name: 'Ad', value: 'anuncio' },
					{ name: 'Ad Set', value: 'conjunto' },
					{ name: 'Campaign', value: 'campanha' },
				],
				default: 'campanha',
				description: 'Only this level. Empty returns the three. Sent as `nivel`.',
			},
			{
				displayName: 'Platform',
				name: 'plataforma',
				type: 'options',
				options: [
					{ name: 'Google', value: 'google' },
					{ name: 'Meta', value: 'meta' },
				],
				default: 'meta',
				description: 'Only this platform. Empty returns both. Sent as `plataforma`.',
			},
			{
				displayName: 'State',
				name: 'estado',
				type: 'options',
				options: [
					{ name: 'Active', value: 'ativo' },
					{ name: 'All', value: 'todos' },
					{ name: 'Paused', value: 'pausado' },
				],
				default: 'ativo',
				description: 'Default: active (or all when item IDs are given). Sent as `estado`.',
			},
			{
				displayName: 'Text',
				name: 'texto',
				type: 'string',
				default: '',
				description:
					'Part of the name of the campaign, ad set or ad (case-insensitive). Empty lists without a name filter. Sent as `texto`.',
			},
		],
	},
	{
		operation: 'getTrafficStandards',
		name: 'Get Traffic Standards',
		description: 'Get the traffic standards (targets) set in the account',
		path: 'traffic-standards',
	},
	{
		operation: 'getTrafficTasks',
		name: 'Get Traffic Tasks',
		description:
			'List the traffic tasks, or get one with its full instruction, limits and last runs',
		path: 'traffic-tasks',
		filters: [
			{
				displayName: 'Task ID',
				name: 'id',
				type: 'string',
				default: '',
				description: 'ID of one task (from the list): the answer then has the whole instruction, the limits and the last runs. Empty lists every task..',
			},
		],
	},
	{
		operation: 'getLeads',
		name: 'Get Leads Report',
		description:
			'Get the number of sign-ups of the period, split by origin, UTM, list, tag or stage',
		path: 'leads',
		period: true,
		filters: [
			{
				displayName: 'Add Daily Series',
				name: 'porDia',
				type: 'boolean',
				default: true,
				description:
					'Whether to add the series of sign-ups per day (with the list, tag and origin filters). Sent as `porDia`.',
			},
			{
				displayName: 'List',
				name: 'lista',
				type: 'string',
				default: '',
				description:
					'Only sign-ups of leads of this list, by NAME (or "Folder / List" if the name repeats). Sent as `lista`.',
			},
			{
				displayName: 'Origin',
				name: 'origem',
				type: 'string',
				default: '',
				placeholder: 'Site',
				description:
					'Only sign-ups of leads of this origin: Site, WhatsApp or Instagram. Sent as `origem`.',
			},
			{
				displayName: 'Split By',
				name: 'por',
				type: 'options',
				options: [
					{ name: 'Channel', value: 'channel' },
					{ name: 'List', value: 'list' },
					{ name: 'Origin', value: 'origin' },
					{ name: 'Stage', value: 'stage' },
					{ name: 'Tag', value: 'tag' },
					{ name: 'UTM Campaign', value: 'utm_campaign' },
					{ name: 'UTM Content', value: 'utm_content' },
					{ name: 'UTM Medium', value: 'utm_medium' },
					{ name: 'UTM Source', value: 'utm_source' },
					{ name: 'UTM Term', value: 'utm_term' },
				],
				default: 'origin',
				description:
					'Split the sign-ups by this field. Empty returns only the total. Does not combine with List, Tag and Origin. Sent as `por`.',
			},
			{
				displayName: 'Tag',
				name: 'tag',
				type: 'string',
				default: '',
				description: 'Only sign-ups of leads with this tag, by NAME',
			},
		],
	},
	{
		operation: 'getSales',
		name: 'Get Sales Report',
		description:
			'Get the sales of the period (count and revenue), split by product, gateway or UTM',
		path: 'sales',
		period: true,
		filters: salesReportFilters,
	},
	{
		operation: 'getSalesList',
		name: 'Get Sales List',
		description: 'List the most recent sales of the period (up to 100) with their details',
		path: 'sales-list',
		period: true,
		filters: salesListFilters,
	},
	{
		operation: 'getLeadJourney',
		name: 'Get Lead Journey',
		description: 'Get the journey of one lead: sign-ups, touches, sales and history',
		path: 'lead-journey',
		required: [{ field: 'journeyLeadId', param: 'leadId', label: 'Lead ID', kind: 'text' }],
		fields: [
			{
				displayName: 'Lead ID',
				name: 'journeyLeadId',
				type: 'string',
				required: true,
				default: '',
				description: 'ID of the lead. Sent as `leadId`.',
			},
		],
	},
	{
		operation: 'getEmail',
		name: 'Get Email Report',
		description: 'Get the email marketing results of the period',
		path: 'email',
		period: true,
	},
	{
		operation: 'getWhatsappGroups',
		name: 'Get WhatsApp Groups Report',
		description: 'Get the WhatsApp groups results of the period or of a launch',
		path: 'whatsapp-groups',
		period: true,
		filters: [
			{
				displayName: 'Launch',
				name: 'lancamento',
				type: 'string',
				default: '',
				description:
					'NAME of a launch of the account. With it, the report uses the dates of the launch and ignores the period. Sent as `lancamento`.',
			},
		],
	},
	{
		operation: 'getSite',
		name: 'Get Site Report',
		description: 'Get the traffic and results of the pages of the site, or of where visits come from',
		path: 'site',
		period: true,
		required: [{ field: 'siteView', param: 'visao', label: 'View', kind: 'text' }],
		fields: [
			{
				displayName: 'View',
				name: 'siteView',
				type: 'options',
				required: true,
				options: [
					{ name: 'Origins', value: 'origens' },
					{ name: 'Pages', value: 'paginas' },
				],
				default: 'paginas',
				description:
					'Pages: traffic and results of the pages of the site. Origins: where sessions, leads and sales come from. Sent as `visao`.',
			},
		],
		filters: [
			{
				displayName: 'Group By',
				name: 'agruparPor',
				type: 'options',
				options: [
					{ name: 'Channel', value: 'channel' },
					{ name: 'Source ID', value: 'source_id' },
					{ name: 'UTM Campaign', value: 'utm_campaign' },
					{ name: 'UTM Content', value: 'utm_content' },
					{ name: 'UTM ID', value: 'utm_id' },
					{ name: 'UTM Medium', value: 'utm_medium' },
					{ name: 'UTM Source', value: 'utm_source' },
					{ name: 'UTM Term', value: 'utm_term' },
				],
				default: 'utm_source',
				description: 'Only for the Origins view (default UTM Source). Sent as `agruparPor`.',
			},
		],
	},
	{
		operation: 'getAccountSummary',
		name: 'Get Account Summary',
		description: 'Get an overview of the account',
		path: 'account-summary',
	},
];

const WEEKLY_SUMMARY = { show: { ...REPORT, operation: ['getWeeklySummary'] } };
const NEW_OPERATIONS = specs.map((spec) => spec.operation);
const PERIOD_OPERATIONS = [
	'getWeeklySummary',
	...specs.filter((spec) => spec.period === true).map((spec) => spec.operation),
];

const operationOptions = [
	{
		name: 'Get Weekly Summary',
		value: 'getWeeklySummary',
		description:
			'Get the totals of a period (ad spend, sign-ups, sales, revenue and MQL levels) for the account and each funnel',
		action: 'Get the weekly summary',
	},
	...specs.map((spec) => ({
		name: spec.name,
		value: spec.operation,
		description: spec.description,
		action: spec.name,
	})),
].sort((a, b) => a.name.localeCompare(b.name));

export const reportOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: REPORT },
		options: operationOptions,
		default: 'getWeeklySummary',
	},
];

const periodFields: INodeProperties[] = [
	{
		displayName: 'Start Date',
		name: 'startDate',
		type: 'string',
		required: true,
		default: '',
		placeholder: '2026-11-03',
		displayOptions: { show: { ...REPORT, operation: PERIOD_OPERATIONS } },
		description: 'First day of the period (included), as YYYY-MM-DD. Sent as `de`.',
	},
	{
		displayName: 'End Date',
		name: 'endDate',
		type: 'string',
		required: true,
		default: '',
		placeholder: '2026-11-09',
		displayOptions: { show: { ...REPORT, operation: PERIOD_OPERATIONS } },
		description:
			'Last day of the period (included), as YYYY-MM-DD. The weekly summary takes at most 366 days counting both. Sent as `ate`.',
	},
];

const weeklySummaryFields: INodeProperties[] = [
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: WEEKLY_SUMMARY,
		options: [
			{
				displayName: 'Funnels',
				name: 'funnels',
				type: 'string',
				default: '',
				placeholder: 'Launch, Evergreen',
				description:
					'Funnel names separated by commas, case-insensitive. Empty returns every funnel. The account total always comes. Sent as `funis`.',
			},
			{
				displayName: 'Timezone',
				name: 'timezone',
				type: 'string',
				default: 'America/Sao_Paulo',
				description: 'IANA time zone in which the days are counted',
			},
		],
	},
];

/** Required fields of the new reports, then their filter collections, one per operation. */
const newReportFields: INodeProperties[] = specs.flatMap((spec) => {
	const displayOptions = { show: { ...REPORT, operation: [spec.operation] } };
	const fields: INodeProperties[] = (spec.fields ?? []).map((field) => ({
		...field,
		displayOptions,
	}));
	if (spec.filters !== undefined) {
		fields.push({
			displayName: 'Filters',
			name: 'filters',
			type: 'collection',
			placeholder: 'Add Filter',
			default: {},
			displayOptions,
			options: spec.filters,
		});
	}
	return fields;
});

const additionalParametersField: INodeProperties = {
	displayName: 'Additional Parameters (JSON)',
	name: 'additionalParameters',
	type: 'json',
	default: '{}',
	displayOptions: { show: { ...REPORT, operation: NEW_OPERATIONS } },
	description:
		'A JSON object with any other query parameter of the report, named as in the API reference (for example {"funil":"Launch"}). Booleans go as true/false, lists as repeated keys and objects as JSON text. The fields above win over this object.',
};

export const reportFields: INodeProperties[] = [
	...periodFields,
	...weeklySummaryFields,
	...newReportFields,
	additionalParametersField,
];

export const reportDescription: INodeProperties[] = [...reportOperations, ...reportFields];

// ---------------------------------------------------------------------------------------------
// Execution

async function getWeeklySummary(this: IExecuteFunctions, i: number): Promise<IDataObject> {
	const options = this.getNodeParameter('options', i, {}) as IDataObject;
	const timezone = String(options.timezone ?? '').trim();
	const funnels = String(options.funnels ?? '').trim();
	const qs = compact({
		de: toDay(this, this.getNodeParameter('startDate', i), 'Start Date', i),
		ate: toDay(this, this.getNodeParameter('endDate', i), 'End Date', i),
		timezone: timezone === '' ? undefined : timezone,
		funis: funnels === '' ? undefined : funnels,
	});
	return dattaCrmRequest.call(this, 'GET', '/reports/weekly-summary', undefined, qs);
}

/** Query parameters whose value is a list (the others are sent as typed). */
const LIST_PARAMETERS = new Set([
	'anuncios',
	'conjuntos',
	'campanhas',
	'produtos',
	'tags',
	'semTags',
	'ids',
]);

/** A list typed in a text field: a JSON array, or names separated by commas. */
function toList(value: string): string[] {
	const text = value.trim();
	if (text.startsWith('[')) {
		try {
			const parsed: unknown = JSON.parse(text);
			if (Array.isArray(parsed)) {
				return parsed.map((item) => String(item).trim()).filter((item) => item !== '');
			}
		} catch {
			// Not JSON: read it as a comma separated list.
		}
	}
	return toStringArray(text);
}

/**
 * The value of a query parameter as the API reads it: booleans as `true`/`false`, objects as JSON
 * text, lists as arrays (the transport repeats the key) and everything else as typed. Returns
 * `undefined` for an empty value.
 */
function queryValue(param: string, value: unknown): unknown {
	if (value === undefined || value === null) return undefined;
	if (typeof value === 'boolean') return value ? 'true' : 'false';
	if (typeof value === 'number') return value;
	if (Array.isArray(value)) {
		const list = value.map((item) => (typeof item === 'string' ? item.trim() : item));
		return list.length === 0 ? undefined : list;
	}
	if (typeof value === 'object') return JSON.stringify(value);
	const text = String(value).trim();
	if (text === '') return undefined;
	if (LIST_PARAMETERS.has(param)) {
		const list = toList(text);
		return list.length === 0 ? undefined : list;
	}
	return text;
}

function buildQuery(context: IExecuteFunctions, spec: ReportSpec, itemIndex: number): IDataObject {
	const qs: IDataObject = {};

	if (spec.period === true) {
		const start = context.getNodeParameter('startDate', itemIndex);
		const end = context.getNodeParameter('endDate', itemIndex);
		qs.de = toDay(context, start, 'Start Date', itemIndex);
		qs.ate = toDay(context, end, 'End Date', itemIndex);
	}

	for (const required of spec.required ?? []) {
		const raw = context.getNodeParameter(required.field, itemIndex, '');
		if (required.kind === 'json') {
			const blank = raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '');
			if (blank) {
				throw new NodeOperationError(context.getNode(), `${required.label} is required`, {
					itemIndex,
				});
			}
			qs[required.param] = typeof raw === 'string' ? raw.trim() : JSON.stringify(raw);
		} else {
			qs[required.param] = requireText(context, raw, required.label, itemIndex);
		}
	}

	const filters = context.getNodeParameter('filters', itemIndex, {}) as IDataObject;
	for (const [param, value] of Object.entries(filters)) {
		const converted = queryValue(param, value);
		if (converted !== undefined) qs[param] = converted;
	}

	// Any other parameter of the report; what the fields above set is kept.
	const extra = context.getNodeParameter('additionalParameters', itemIndex, '{}');
	if (!(typeof extra === 'string' && extra.trim() === '')) {
		const parsed = parseJsonObject(context, extra, 'Additional Parameters', itemIndex);
		for (const [param, value] of Object.entries(parsed)) {
			if (qs[param] !== undefined) continue;
			const converted = queryValue(param, value);
			if (converted !== undefined) qs[param] = converted;
		}
	}
	return qs;
}

function reportOperation(spec: ReportSpec): ResourceExecutor {
	return async function (this: IExecuteFunctions, i: number): Promise<IDataObject> {
		const data = (await dattaCrmRequest.call(
			this,
			'GET',
			`/reports/${spec.path}`,
			undefined,
			buildQuery(this, spec, i),
		)) as unknown;
		// The report is one object; a list (if a report ever returns one) stays together as one item.
		return Array.isArray(data) ? { data: data as IDataObject[] } : ((data ?? {}) as IDataObject);
	};
}

const operations: Record<string, ResourceExecutor> = {
	getWeeklySummary,
	...Object.fromEntries(specs.map((spec) => [spec.operation, reportOperation(spec)])),
};

export async function executeReport(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject | IDataObject[]> {
	return runOperation(this, itemIndex, 'report', operations);
}
