import { type IDataObject, type IExecuteFunctions, type INodeProperties } from 'n8n-workflow';
import { compact, fetchMany, runOperation, type ResourceExecutor } from '../shared/utils';

const AD_ENTITY = { resource: ['adEntity'] };

/** Largest `limit` of `GET /ad-entities`. */
const PAGE_SIZE = 500;

export const adEntityOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: AD_ENTITY },
		options: [
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Get the campaigns, ad sets and ads saved in the account',
				action: 'Get many ad entities',
			},
		],
		default: 'getAll',
	},
];

export const adEntityFields: INodeProperties[] = [
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		displayOptions: { show: AD_ENTITY },
		description: 'Whether to return all results or only up to a given limit',
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		displayOptions: { show: { ...AD_ENTITY, returnAll: [false] } },
		description: 'Max number of results to return',
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: AD_ENTITY },
		options: [
			{
				displayName: 'Level',
				name: 'level',
				type: 'options',
				options: [
					{ name: 'Ad', value: 'ad' },
					{ name: 'Ad Set', value: 'adset' },
					{ name: 'Campaign', value: 'campaign' },
				],
				default: 'campaign',
				description: 'Only this level',
			},
			{
				displayName: 'Platform',
				name: 'platform',
				type: 'options',
				options: [
					{ name: 'Google', value: 'google' },
					{ name: 'LinkedIn', value: 'linkedin' },
					{ name: 'Meta', value: 'meta' },
					{ name: 'TikTok', value: 'tiktok' },
				],
				default: 'meta',
				description: 'Only this ad platform',
			},
		],
	},
];

export const adEntityDescription: INodeProperties[] = [...adEntityOperations, ...adEntityFields];

async function getManyAdEntities(this: IExecuteFunctions, i: number): Promise<IDataObject[]> {
	const filters = this.getNodeParameter('filters', i, {}) as IDataObject;
	return fetchMany(
		this,
		i,
		'/ad-entities',
		compact({ platform: filters.platform, level: filters.level }),
		PAGE_SIZE,
	);
}

const operations: Record<string, ResourceExecutor> = {
	getAll: getManyAdEntities,
};

export async function executeAdEntity(
	this: IExecuteFunctions,
	itemIndex: number,
): Promise<IDataObject | IDataObject[]> {
	return runOperation(this, itemIndex, 'ad entity', operations);
}
