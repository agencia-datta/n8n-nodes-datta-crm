import type { IDataObject, IExecuteFunctions, INodeProperties } from 'n8n-workflow';
import { dattaCrmRequest } from '../shared/transport';
import {
	compact,
	fetchMany,
	idPath,
	parseJsonObject,
	requireNonEmptyBody,
	requireText,
	removedOperation,
	runOperation,
	type ResourceExecutor,
} from '../shared/utils';

const AUTOMATION = { resource: ['automation'] };

const ID_OPERATIONS = ['update', 'activate', 'pause', 'get'];

const STATUS_OPTIONS = [
	{ name: 'Active', value: 'active', description: 'Runs on every matching event' },
	{ name: 'Draft', value: 'draft', description: 'Saved but never runs' },
	{ name: 'Paused', value: 'paused', description: 'Stops running until activated again' },
];

/** Statuses the API accepts when writing: turning an automation on is done inside Datta CRM. */
const WRITE_STATUS_OPTIONS = STATUS_OPTIONS.filter((option) => option.value !== 'active');

const DEFINITION_DESCRIPTION =
	'The whole flow as a v2 graph: <code>{"version": 2, "nodes": [...], "edges": [...]}</code>. Every flow starts at a trigger node (<code>type: "trigger"</code> with <code>event</code>); action (<code>type: "action"</code> with <code>action</code> and <code>config</code>), wait and condition nodes are linked from it by edges (<code>{"from", "to"}</code>, plus <code>branch: "true"</code>/<code>"false"</code> out of a condition). Use <b>Get Builder Options</b> for the events, filter paths and action config, and <b>Get WhatsApp Senders</b> for the numbers';

const EXAMPLE_DEFINITION = JSON.stringify(
	{
		version: 2,
		nodes: [
			{ id: 'trigger_0', type: 'trigger', event: 'lead.created' },
			{
				id: 'tag_1',
				type: 'action',
				action: 'tag.apply',
				config: { tag: 'Novo lead' },
			},
		],
		edges: [{ from: 'trigger_0', to: 'tag_1' }],
	},
	null,
	2,
);

export const automationOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: AUTOMATION },
		options: [
			{
				name: 'Activate',
				value: 'activate',
				description: 'Turning an automation on is done inside Datta CRM: the API refuses it (crm_only)',
				action: 'Activate an automation',
			},
			{
				name: 'Create',
				value: 'create',
				description: 'Create an automation with its whole flow, as a draft or paused',
				action: 'Create an automation',
			},
			{
				name: 'Get',
				value: 'get',
				description: 'Get an automation with its flow',
				action: 'Get an automation',
			},
			{
				name: 'Get Builder Options',
				value: 'getBuilderOptions',
				description:
					'Get the trigger events, filter fields, action types and tags used to build a flow',
				action: 'Get the options to build an automation',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Get many automations',
				action: 'Get many automations',
			},
			{
				name: 'Get WhatsApp Senders',
				value: 'getWhatsappSenders',
				description: 'Get the WhatsApp connections (and their templates) a flow can send from',
				action: 'Get the whatsapp senders of automations',
			},
			{
				name: 'Pause',
				value: 'pause',
				description: 'Stop an automation from running',
				action: 'Pause an automation',
			},
			{
				name: 'Update',
				value: 'update',
				description:
					'Change the name, status or flow of an automation. The flow of an active one is changed in Datta CRM.',
				action: 'Update an automation',
			},
		],
		default: 'create',
	},
];

export const automationFields: INodeProperties[] = [
	{
		displayName: 'Automation Name or ID',
		name: 'automationId',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getAutomations' },
		required: true,
		default: '',
		displayOptions: { show: { ...AUTOMATION, operation: ID_OPERATIONS } },
		description:
			'Automation to work on. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
	},
	{
		displayName: 'Name',
		name: 'name',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { ...AUTOMATION, operation: ['create'] } },
		description: 'Name of the automation',
	},
	{
		displayName: 'Definition',
		name: 'definition',
		type: 'json',
		required: true,
		default: EXAMPLE_DEFINITION,
		displayOptions: { show: { ...AUTOMATION, operation: ['create'] } },
		description: DEFINITION_DESCRIPTION,
	},
	{
		displayName: 'Status',
		name: 'status',
		type: 'options',
		options: WRITE_STATUS_OPTIONS,
		default: 'draft',
		displayOptions: { show: { ...AUTOMATION, operation: ['create'] } },
		description: 'Initial status. The automation does not run: turn it on in Datta CRM.',
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { ...AUTOMATION, operation: ['update'] } },
		options: [
			{
				displayName: 'Definition',
				name: 'definition',
				type: 'json',
				default: EXAMPLE_DEFINITION,
				description:
					'The whole flow as a v2 graph, replacing the current one; runs waiting at a step that left the flow are cancelled. Use <b>Get Builder Options</b> for the events, filter paths and action config, and <b>Get WhatsApp Senders</b> for the numbers.',
			},
			{
				displayName: 'Name',
				name: 'name',
				type: 'string',
				default: '',
				description: 'New name of the automation',
			},
			{
				displayName: 'Status',
				name: 'status',
				type: 'options',
				options: WRITE_STATUS_OPTIONS,
				default: 'paused',
				description: 'New status of the automation. Turning it on is done in Datta CRM.',
			},
		],
	},
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		displayOptions: { show: { ...AUTOMATION, operation: ['getAll'] } },
		description: 'Whether to return all results or only up to a given limit',
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		displayOptions: { show: { ...AUTOMATION, operation: ['getAll'], returnAll: [false] } },
		description: 'Max number of results to return',
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: { ...AUTOMATION, operation: ['getAll'] } },
		options: [
			{
				displayName: 'Status',
				name: 'status',
				type: 'options',
				options: STATUS_OPTIONS,
				default: 'active',
				description: 'Only automations with this status',
			},
			{
				displayName: 'Trigger Event',
				name: 'trigger',
				type: 'string',
				default: '',
				placeholder: 'sale.paid',
				description: 'Only automations started by this event',
			},
		],
	},
];

export const automationDescription: INodeProperties[] = [
	...automationOperations,
	...automationFields,
];

function automationPath(context: IExecuteFunctions, itemIndex: number): string {
	return idPath(context, itemIndex, '/automations', 'automationId', 'Automation');
}

async function createAutomation(this: IExecuteFunctions, i: number): Promise<IDataObject> {
	const name = requireText(this, this.getNodeParameter('name', i, ''), 'Name', i);
	const definition = parseJsonObject(this, this.getNodeParameter('definition', i), 'Definition', i);
	const status = this.getNodeParameter('status', i, 'draft') as string;
	return dattaCrmRequest.call(this, 'POST', '/automations', { name, definition, status });
}

async function updateAutomation(this: IExecuteFunctions, i: number): Promise<IDataObject> {
	const path = automationPath(this, i);
	const fields = this.getNodeParameter('updateFields', i, {}) as IDataObject;
	const body = compact({
		name: typeof fields.name === 'string' ? fields.name.trim() : undefined,
		status: fields.status,
		definition:
			fields.definition === undefined || fields.definition === ''
				? undefined
				: parseJsonObject(this, fields.definition, 'Definition', i),
	});
	requireNonEmptyBody(this, body, i, 'Update Fields');
	return dattaCrmRequest.call(this, 'PATCH', path, body);
}

function setStatus(status: string): ResourceExecutor {
	return async function (this: IExecuteFunctions, i: number): Promise<IDataObject> {
		return dattaCrmRequest.call(this, 'PATCH', automationPath(this, i), { status });
	};
}

async function getAutomation(this: IExecuteFunctions, i: number): Promise<IDataObject> {
	return dattaCrmRequest.call(this, 'GET', automationPath(this, i));
}

async function getManyAutomations(this: IExecuteFunctions, i: number): Promise<IDataObject[]> {
	const filters = this.getNodeParameter('filters', i, {}) as IDataObject;
	const trigger = typeof filters.trigger === 'string' ? filters.trigger.trim() : undefined;
	return fetchMany(this, i, '/automations', compact({ status: filters.status, trigger }));
}

async function getBuilderOptions(this: IExecuteFunctions): Promise<IDataObject> {
	return dattaCrmRequest.call(this, 'GET', '/automations/trigger-options');
}

async function getWhatsappSenders(this: IExecuteFunctions): Promise<IDataObject> {
	return dattaCrmRequest.call(this, 'GET', '/automations/whatsapp-senders');
}

const operations: Record<string, ResourceExecutor> = {
	create: createAutomation,
	update: updateAutomation,
	activate: setStatus('active'),
	pause: setStatus('paused'),
	delete: removedOperation(
		'Delete',
		'Delete the automation in Datta CRM (https://dattacrm.com.br/automacoes). To only stop it from running, use the Pause operation.',
	),
	get: getAutomation,
	getAll: getManyAutomations,
	getBuilderOptions,
	getWhatsappSenders,
};

export async function executeAutomation(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject | IDataObject[]> {
	return runOperation(this, itemIndex, 'automation', operations);
}
