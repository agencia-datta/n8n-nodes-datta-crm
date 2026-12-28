import {
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
	type IDataObject,
	type IExecuteFunctions,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
	type JsonObject,
} from 'n8n-workflow';
import { adEntityDescription, executeAdEntity } from './resources/adEntity';
import { adMetricDescription, executeAdMetric } from './resources/adMetrics';
import { automationDescription, executeAutomation } from './resources/automation';
import { customFieldDescription, executeCustomField } from './resources/customField';
import { emailCampaignDescription, executeEmailCampaign } from './resources/emailCampaign';
import { executeFolder, folderDescription } from './resources/folder';
import { executeForm, formDescription } from './resources/form';
import { executeLead, leadDescription } from './resources/lead';
import { executeList, listDescription } from './resources/list';
import { executeLossReason, lossReasonDescription } from './resources/lossReason';
import { executeReport, reportDescription } from './resources/report';
import { executeSale, saleDescription } from './resources/sale';
import {
	getAllStages,
	getAutomations,
	getCustomFields,
	getEvents,
	getFolders,
	getForms,
	getLists,
	getLossReasons,
	getMembers,
	getMembersWithNoOwner,
	getStages,
	getTags,
} from './shared/loadOptions';
import type { ResourceExecutor } from './shared/utils';

/** One executor per resource. Add a resource here and in the `resource` options below. */
const executors: Record<string, ResourceExecutor> = {
	lead: executeLead,
	list: executeList,
	customField: executeCustomField,
	folder: executeFolder,
	lossReason: executeLossReason,
	sale: executeSale,
	adMetric: executeAdMetric,
	adEntity: executeAdEntity,
	form: executeForm,
	emailCampaign: executeEmailCampaign,
	report: executeReport,
	automation: executeAutomation,
};

export class DattaCrm implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Datta CRM',
		name: 'dattaCrm',
		icon: { light: 'file:dattaCrm.svg', dark: 'file:dattaCrm.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Create and update leads, sales, custom fields, forms and automations, prepare email campaign drafts, send and read ad metrics, and read reports, in Datta CRM',
		defaults: {
			name: 'Datta CRM',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'dattaCrmApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Ad Entity', value: 'adEntity' },
					{ name: 'Ad Metric', value: 'adMetric' },
					{ name: 'Automation', value: 'automation' },
					{ name: 'Custom Field', value: 'customField' },
					{ name: 'Email Campaign', value: 'emailCampaign' },
					{ name: 'Folder', value: 'folder' },
					{ name: 'Form', value: 'form' },
					{ name: 'Lead', value: 'lead' },
					{ name: 'List', value: 'list' },
					{ name: 'Loss Reason', value: 'lossReason' },
					{ name: 'Report', value: 'report' },
					{ name: 'Sale', value: 'sale' },
				],
				default: 'lead',
			},
			...leadDescription,
			...listDescription,
			...customFieldDescription,
			...folderDescription,
			...lossReasonDescription,
			...saleDescription,
			...adMetricDescription,
			...adEntityDescription,
			...formDescription,
			...emailCampaignDescription,
			...reportDescription,
			...automationDescription,
		],
	};

	methods = {
		loadOptions: {
			getAllStages,
			getAutomations,
			getCustomFields,
			getEvents,
			getFolders,
			getForms,
			getLists,
			getLossReasons,
			getMembers,
			getMembersWithNoOwner,
			getStages,
			getTags,
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const executor = executors[resource];
				if (executor === undefined) {
					throw new NodeOperationError(this.getNode(), `Unknown resource "${resource}"`, {
						itemIndex: i,
					});
				}
				const result = await executor.call(this, i);
				returnData.push(
					...this.helpers.constructExecutionMetaData(this.helpers.returnJsonArray(result), {
						itemData: { item: i },
					}),
				);
			} catch (error) {
				if (this.continueOnFail()) {
					const { message, description } = error as {
						message: string;
						description?: string | null;
					};
					const json: IDataObject = { error: message };
					// The API error description carries the code, request ID and validation details.
					if (typeof description === 'string' && description !== '') json.description = description;
					returnData.push({ json, pairedItem: { item: i } });
					continue;
				}
				if (error instanceof NodeApiError) {
					error.context.itemIndex ??= i;
					// The constructor returns an existing NodeApiError unchanged.
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject);
				}
				// The constructor returns an existing NodeOperationError unchanged.
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}
