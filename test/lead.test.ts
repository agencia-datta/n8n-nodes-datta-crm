import { describe, expect, it } from 'vitest';
import type { INodeProperties } from 'n8n-workflow';
import { DattaCrm } from '../nodes/DattaCrm/DattaCrm.node';
import { apiError, createExecuteContext, ok, page, type Params } from './helpers';

const BASE = 'https://crm.example.com/api/v1';
const LEAD_ID = '11111111-1111-4111-8111-111111111111';
const PLAN_FIELD = { key: 'plano', label: 'Plan', type: 'text', options: [] };

type Options = Parameters<typeof createExecuteContext>[0];

async function run(
	params: Params | Params[],
	responses: NonNullable<Options>['responses'],
	extra: Options = {},
) {
	const { ctx, request } = createExecuteContext({ params, responses, ...extra });
	const result = await new DattaCrm().execute.call(ctx);
	const calls = request.mock.calls.map((call) => call[1]);
	return { items: result[0], calls, request };
}

function lead(extra: Params = {}) {
	return { id: LEAD_ID, name: 'Ana', email: 'ana@example.com', ...extra };
}

describe('Lead: Create or Update', () => {
	it('posts only the filled fields, with tags and a typed custom field', async () => {
		const { items, calls } = await run(
			{
				resource: 'lead',
				operation: 'upsert',
				email: 'ana@example.com',
				phone: '',
				additionalFields: {
					name: '',
					tags: ['vip'],
					listIds: [],
					customFields: { entries: [{ key: 'plano', value: 'ouro' }] },
				},
			},
			[ok([PLAN_FIELD]), ok({ lead: lead(), result: 'created' }, undefined, 201)],
		);

		expect(calls).toHaveLength(2);
		expect(calls[0]).toMatchObject({ method: 'GET', url: `${BASE}/custom-fields` });
		expect(calls[1]).toMatchObject({
			method: 'POST',
			url: `${BASE}/leads`,
			body: { email: 'ana@example.com', tags: ['vip'], customFields: { plano: 'ouro' } },
		});
		expect(Object.keys(calls[1].body as object).sort()).toEqual(['customFields', 'email', 'tags']);
		expect(items).toEqual([{ json: { lead: lead(), result: 'created' }, pairedItem: { item: 0 } }]);
	});

	it('does not fetch the custom field catalog when no custom field is used', async () => {
		const { calls } = await run(
			{ resource: 'lead', operation: 'upsert', email: 'ana@example.com', phone: '' },
			[ok({ lead: lead(), result: 'matched' })],
		);

		expect(calls).toHaveLength(1);
		expect(calls[0].body).toEqual({ email: 'ana@example.com' });
	});

	it('sends every additional field with the contract key names, without stage or value', async () => {
		const { calls } = await run(
			{
				resource: 'lead',
				operation: 'upsert',
				email: '',
				phone: '+5511999999999',
				listIds: ['l1'],
				additionalFields: {
					name: 'Ana',
					tags: 'a, b',
					pipelineId: 'p1',
					stageId: 's1',
					ownerId: 'm1',
					value: 0,
					source: 'n8n',
					utm: { source: 'g', medium: '', campaign: 'c' },
					mode: 'createOnly',
				},
			},
			[ok({ lead: lead(), result: 'created' }, undefined, 201)],
		);

		expect(calls[0].body).toEqual({
			phone: '+5511999999999',
			name: 'Ana',
			tags: ['a', 'b'],
			listIds: ['l1'],
			ownerId: 'm1',
			source: 'n8n',
			utm: { source: 'g', campaign: 'c' },
			mode: 'createOnly',
		});
	});

	it('sends UTM ID and the filled tracking fields trimmed, without the empty ones', async () => {
		const { calls } = await run(
			{
				resource: 'lead',
				operation: 'upsert',
				email: 'ana@example.com',
				additionalFields: {
					utm: { source: 'meta', id: '120' },
					tracking: {
						fbclid: ' FB-1 ',
						gclid: '',
						gbraid: ' GB-1 ',
						wbraid: '',
						fbc: 'fb.1.1700000000000.FB-1',
						fbp: 'fb.1.1700000000000.42',
						ttclid: '   ',
						ctwaClid: 'CTWA-1',
						sourceId: 'AD-1',
						pageUrl: 'https://example.com/offer?utm_source=meta',
						referrer: 'https://www.instagram.com/',
					},
				},
			},
			[ok({ lead: lead(), result: 'created' }, undefined, 201)],
		);

		expect(calls[0].body).toEqual({
			email: 'ana@example.com',
			utm: { source: 'meta', id: '120' },
			tracking: {
				fbclid: 'FB-1',
				gbraid: 'GB-1',
				fbc: 'fb.1.1700000000000.FB-1',
				fbp: 'fb.1.1700000000000.42',
				ctwaClid: 'CTWA-1',
				sourceId: 'AD-1',
				pageUrl: 'https://example.com/offer?utm_source=meta',
				referrer: 'https://www.instagram.com/',
			},
		});
	});

	it('omits Tracking when every tracking field is empty', async () => {
		const { calls } = await run(
			{
				resource: 'lead',
				operation: 'upsert',
				email: 'ana@example.com',
				additionalFields: { tracking: { fbclid: '', pageUrl: '  ' } },
			},
			[ok({ lead: lead(), result: 'created' }, undefined, 201)],
		);

		expect(calls[0].body).toEqual({ email: 'ana@example.com' });
	});

	it('sends Captured At as ISO 8601 and Event ID trimmed', async () => {
		const { calls } = await run(
			{
				resource: 'lead',
				operation: 'upsert',
				email: 'ana@example.com',
				additionalFields: { occurredAt: '2026-10-30T09:15:00-03:00', eventId: '  evt-1  ' },
			},
			[ok({ lead: lead(), result: 'created' }, undefined, 201)],
		);

		expect(calls[0].body).toEqual({
			email: 'ana@example.com',
			occurredAt: '2026-10-30T12:15:00.000Z',
			eventId: 'evt-1',
		});
	});

	it('reads a Captured At without a zone in the workflow timezone', async () => {
		const { calls } = await run(
			{
				resource: 'lead',
				operation: 'upsert',
				email: 'ana@example.com',
				additionalFields: { occurredAt: '2026-10-30T09:15:00' },
			},
			[ok({ lead: lead(), result: 'created' }, undefined, 201)],
			{ timezone: 'America/Sao_Paulo' },
		);

		expect(calls[0].body).toEqual({
			email: 'ana@example.com',
			occurredAt: '2026-10-30T12:15:00.000Z',
		});
	});

	it('omits an empty Captured At and Event ID, and rejects a long Event ID', async () => {
		const { calls } = await run(
			{
				resource: 'lead',
				operation: 'upsert',
				email: 'ana@example.com',
				additionalFields: { occurredAt: '', eventId: '   ' },
			},
			[ok({ lead: lead(), result: 'created' }, undefined, 201)],
		);
		expect(calls[0].body).toEqual({ email: 'ana@example.com' });

		await expect(
			run(
				{
					resource: 'lead',
					operation: 'upsert',
					email: 'ana@example.com',
					additionalFields: { eventId: 'x'.repeat(201) },
				},
				[],
			),
		).rejects.toThrow('"Event ID" must have at most 200 characters');
	});

	it('merges lists still saved in Additional Fields by 0.1.x workflows', async () => {
		const { calls } = await run(
			{
				resource: 'lead',
				operation: 'upsert',
				email: 'ana@example.com',
				listIds: ['l1'],
				additionalFields: { listIds: ['l2', 'l1'] },
			},
			[ok({ lead: lead(), result: 'created' }, undefined, 201)],
		);

		expect(calls[0].body).toEqual({ email: 'ana@example.com', listIds: ['l1', 'l2'] });
	});

	it('fetches the custom field catalog once for several items', async () => {
		const params = (value: string): Params => ({
			resource: 'lead',
			operation: 'upsert',
			email: 'ana@example.com',
			additionalFields: { customFields: { entries: [{ key: 'plano', value }] } },
		});
		const { calls, items } = await run(
			[params('ouro'), params('prata')],
			[
				ok([PLAN_FIELD]),
				ok({ lead: lead(), result: 'created' }, undefined, 201),
				ok({ lead: lead(), result: 'matched' }),
			],
		);

		expect(calls.map((c) => c.url)).toEqual([
			`${BASE}/custom-fields`,
			`${BASE}/leads`,
			`${BASE}/leads`,
		]);
		expect(items.map((i) => i.pairedItem)).toEqual([{ item: 0 }, { item: 1 }]);
	});

	it('throws when both email and phone are empty', async () => {
		await expect(
			run({ resource: 'lead', operation: 'upsert', email: '  ', phone: '' }, []),
		).rejects.toThrow('Provide an email or a phone');
	});

	it('with continueOnFail returns an { error } item instead of throwing', async () => {
		const { items, request } = await run(
			{ resource: 'lead', operation: 'upsert', email: '', phone: '' },
			[],
			{ continueOnFail: true },
		);

		expect(request).not.toHaveBeenCalled();
		expect(items).toEqual([
			{
				json: {
					error: 'Provide an email or a phone',
					description: 'The CRM matches and creates leads by phone or email.',
				},
				pairedItem: { item: 0 },
			},
		]);
	});

	it('with continueOnFail returns the API message and its description for an API error', async () => {
		const { items } = await run(
			{ resource: 'lead', operation: 'upsert', email: 'ana@example.com' },
			[
				apiError(400, 'validation_error', 'Informe um e-mail válido.', {
					requestId: 'req_42',
					details: [{ path: 'email', message: 'e-mail inválido' }],
				}),
			],
			{ continueOnFail: true },
		);

		expect(items).toEqual([
			{
				json: {
					error: 'Informe um e-mail válido.',
					description: 'code: validation_error · requestId: req_42\nemail: e-mail inválido',
				},
				pairedItem: { item: 0 },
			},
		]);
	});

	it('rethrows an API error without continueOnFail', async () => {
		await expect(
			run({ resource: 'lead', operation: 'upsert', email: 'ana@example.com' }, [
				apiError(409, 'plan_limit', 'Limite do plano atingido.'),
			]),
		).rejects.toThrow('Limite do plano atingido.');
	});
});

describe('Lead: Get', () => {
	it('gets by id with GET /leads/{id}', async () => {
		const { items, calls } = await run(
			{ resource: 'lead', operation: 'get', searchBy: 'id', leadId: LEAD_ID },
			[ok(lead())],
		);

		expect(calls[0]).toMatchObject({ method: 'GET', url: `${BASE}/leads/${LEAD_ID}` });
		expect(items.map((i) => i.json)).toEqual([lead()]);
	});

	it('rejects an empty lead id instead of listing every lead', async () => {
		await expect(
			run({ resource: 'lead', operation: 'get', searchBy: 'id', leadId: ' ' }, []),
		).rejects.toThrow('Lead ID is required');
	});

	it('by email with no match returns no items', async () => {
		const { items, calls } = await run(
			{ resource: 'lead', operation: 'get', searchBy: 'email', email: 'x@example.com' },
			[page([], null)],
		);

		expect(calls[0]).toMatchObject({
			method: 'GET',
			url: `${BASE}/leads`,
			qs: { email: 'x@example.com', limit: 1 },
		});
		expect(items).toEqual([]);
	});

	it('by email with a match returns the first lead', async () => {
		const { items } = await run(
			{ resource: 'lead', operation: 'get', searchBy: 'email', email: 'ana@example.com' },
			[page([lead(), lead({ id: 'other' })], 'next')],
		);

		expect(items.map((i) => i.json)).toEqual([lead()]);
	});

	it('by phone sends the phone filter', async () => {
		const { calls } = await run(
			{ resource: 'lead', operation: 'get', searchBy: 'phone', phone: '+5511999999999' },
			[page([lead()], null)],
		);

		expect(calls[0].qs).toEqual({ phone: '+5511999999999', limit: 1 });
	});

	it('with continueOnFail and no match still returns no items for that input', async () => {
		const { items } = await run(
			[
				{ resource: 'lead', operation: 'get', searchBy: 'email', email: 'x@example.com' },
				{ resource: 'lead', operation: 'get', searchBy: 'email', email: 'ana@example.com' },
			],
			[page([], null), page([lead()], null)],
		);

		expect(items).toEqual([{ json: lead(), pairedItem: { item: 1 } }]);
	});
});

describe('Lead: Get Many', () => {
	it('Return All follows the cursor', async () => {
		const { items, calls } = await run(
			{
				resource: 'lead',
				operation: 'getAll',
				returnAll: true,
				filters: { tag: 'vip', updatedSince: '2026-10-20T10:00:00.000Z' },
			},
			[page([lead({ id: 'a' })], 'c2'), page([lead({ id: 'b' })], null)],
		);

		expect(calls).toHaveLength(2);
		expect(calls[0]).toMatchObject({
			method: 'GET',
			url: `${BASE}/leads`,
			qs: { tag: 'vip', updatedSince: '2026-10-20T10:00:00.000Z', limit: 200 },
		});
		expect(calls[1].qs).toMatchObject({ cursor: 'c2' });
		expect(items.map((i) => (i.json as { id: string }).id)).toEqual(['a', 'b']);
	});

	it('with a limit of 10 sends limit 10 once', async () => {
		const { calls } = await run(
			{ resource: 'lead', operation: 'getAll', returnAll: false, limit: 10 },
			[
				page(
					Array.from({ length: 10 }, (_, n) => lead({ id: `l${n}` })),
					'more',
				),
			],
		);

		expect(calls).toHaveLength(1);
		expect(calls[0].qs).toEqual({ limit: 10 });
	});

	it('sends every filter with the contract names and converts updatedSince to ISO', async () => {
		const { calls } = await run(
			{
				resource: 'lead',
				operation: 'getAll',
				returnAll: false,
				limit: 5,
				filters: {
					email: 'a@b.com',
					phone: '+55',
					tag: 'vip',
					listId: 'l1',
					pipelineId: 'p1',
					stageId: 's1',
					updatedSince: '2026-10-20T10:00:00',
				},
			},
			[page([], null)],
			{ timezone: 'America/Sao_Paulo' },
		);

		expect(calls[0].qs).toEqual({
			email: 'a@b.com',
			phone: '+55',
			tag: 'vip',
			listId: 'l1',
			stageId: 's1',
			updatedSince: '2026-10-20T13:00:00.000Z',
			limit: 5,
		});
	});

	it('sends capturedSince, origin and includeHidden, with capturedSince in ISO', async () => {
		const { calls } = await run(
			{
				resource: 'lead',
				operation: 'getAll',
				returnAll: false,
				limit: 5,
				filters: {
					capturedSince: '2026-10-30T00:00:00',
					origin: 'whatsapp',
					includeHidden: true,
				},
			},
			[page([], null)],
			{ timezone: 'America/Sao_Paulo' },
		);

		expect(calls[0].qs).toEqual({
			capturedSince: '2026-10-30T03:00:00.000Z',
			origin: 'whatsapp',
			includeHidden: 'true',
			limit: 5,
		});
	});

	it('leaves includeHidden out when it is off', async () => {
		const { calls } = await run(
			{
				resource: 'lead',
				operation: 'getAll',
				returnAll: false,
				limit: 5,
				filters: { includeHidden: false, capturedSince: '2026-10-30T00:00:00.000Z' },
			},
			[page([], null)],
		);

		expect(calls[0].qs).toEqual({ capturedSince: '2026-10-30T00:00:00.000Z', limit: 5 });
	});

	it('rejects an invalid capturedSince', async () => {
		await expect(
			run(
				{
					resource: 'lead',
					operation: 'getAll',
					returnAll: true,
					filters: { capturedSince: 'garbage' },
				},
				[],
			),
		).rejects.toThrow('"Captured Since" is not a valid date');
	});

	it('rejects an invalid updatedSince', async () => {
		await expect(
			run(
				{
					resource: 'lead',
					operation: 'getAll',
					returnAll: true,
					filters: { updatedSince: 'garbage' },
				},
				[],
			),
		).rejects.toThrow('"Updated Since" is not a valid date');
	});
});

describe('Lead: Update', () => {
	it('sends ownerId null when "No Owner" is chosen', async () => {
		const { calls } = await run(
			{
				resource: 'lead',
				operation: 'update',
				leadId: LEAD_ID,
				updateFields: { ownerId: '__none__' },
			},
			[ok({ lead: lead() })],
		);

		expect(calls[0]).toMatchObject({
			method: 'PATCH',
			url: `${BASE}/leads/${LEAD_ID}`,
			body: { ownerId: null },
		});
	});

	it('sends the filled fields and types custom fields, without value or loss reason', async () => {
		const { calls } = await run(
			{
				resource: 'lead',
				operation: 'update',
				leadId: LEAD_ID,
				updateFields: {
					name: 'Ana B',
					email: '',
					value: 0,
					lossReason: 'price',
					customFields: { entries: [{ key: 'plano', value: 'ouro' }] },
				},
			},
			[ok([PLAN_FIELD]), ok({ lead: lead() })],
		);

		expect(calls[1].body).toEqual({ name: 'Ana B', customFields: { plano: 'ouro' } });
	});

	it('throws when no field was chosen', async () => {
		await expect(
			run({ resource: 'lead', operation: 'update', leadId: LEAD_ID, updateFields: {} }, []),
		).rejects.toThrow('Choose at least one field to update');
	});
});

describe('Lead: tags and lists', () => {
	it('Add Tags patches addTags from a comma separated string', async () => {
		const { calls } = await run(
			{ resource: 'lead', operation: 'addTags', leadId: LEAD_ID, tags: 'a, b' },
			[ok({ lead: lead() })],
		);

		expect(calls[0]).toMatchObject({
			method: 'PATCH',
			url: `${BASE}/leads/${LEAD_ID}`,
			body: { addTags: ['a', 'b'] },
		});
	});

	it('Remove Tags patches removeTags from a multiOptions array', async () => {
		const { calls } = await run(
			{ resource: 'lead', operation: 'removeTags', leadId: LEAD_ID, tags: ['a'] },
			[ok({ lead: lead() })],
		);

		expect(calls[0].body).toEqual({ removeTags: ['a'] });
	});

	it('Add Tags without tags throws', async () => {
		await expect(
			run({ resource: 'lead', operation: 'addTags', leadId: LEAD_ID, tags: [] }, []),
		).rejects.toThrow('Choose at least one tag');
	});

	it('Add to Lists and Remove from Lists patch the list ids', async () => {
		const added = await run(
			{ resource: 'lead', operation: 'addToLists', leadId: LEAD_ID, listIds: ['l1', 'l2'] },
			[ok({ lead: lead() })],
		);
		const removed = await run(
			{ resource: 'lead', operation: 'removeFromLists', leadId: LEAD_ID, listIds: 'l1' },
			[ok({ lead: lead() })],
		);

		expect(added.calls[0].body).toEqual({ addListIds: ['l1', 'l2'] });
		expect(removed.calls[0].body).toEqual({ removeListIds: ['l1'] });
	});

	it('Add to Lists without lists throws', async () => {
		await expect(
			run({ resource: 'lead', operation: 'addToLists', leadId: LEAD_ID, listIds: '' }, []),
		).rejects.toThrow('Choose at least one list');
	});
});

describe('Lead: Update in List', () => {
	const membership = {
		listId: 'l1',
		listName: 'Leads',
		folderId: 'f1',
		folderName: 'WhatsApp',
		origin: 'whatsapp',
		stageId: 's3',
		stageName: 'Perdido',
		stageKind: 'lost',
		stageEnteredAt: '2026-10-25T10:00:00.000Z',
		value: 0,
		lossReasonId: 'r1',
	};

	it('patches the lead in the list with stage, value 0 and loss reason', async () => {
		const { items, calls } = await run(
			{
				resource: 'lead',
				operation: 'updateInList',
				leadId: LEAD_ID,
				listId: 'l1',
				listFields: { stageId: 's3', value: 0, lossReasonId: 'r1' },
			},
			[ok(membership)],
		);

		expect(calls[0]).toMatchObject({
			method: 'PATCH',
			url: `${BASE}/leads/${LEAD_ID}/lists/l1`,
		});
		expect(calls[0].body).toEqual({ stageId: 's3', value: 0, lossReasonId: 'r1' });
		expect(items.map((i) => i.json)).toEqual([membership]);
	});

	it('sends only the chosen field', async () => {
		const { calls } = await run(
			{
				resource: 'lead',
				operation: 'updateInList',
				leadId: LEAD_ID,
				listId: 'l1',
				listFields: { stageId: 's2', lossReasonId: '' },
			},
			[ok(membership)],
		);

		expect(calls[0].body).toEqual({ stageId: 's2' });
	});

	it('throws when no field was chosen', async () => {
		await expect(
			run(
				{
					resource: 'lead',
					operation: 'updateInList',
					leadId: LEAD_ID,
					listId: 'l1',
					listFields: {},
				},
				[],
			),
		).rejects.toThrow('Choose at least one field to update');
	});

	it('throws when the list is empty', async () => {
		await expect(
			run(
				{
					resource: 'lead',
					operation: 'updateInList',
					leadId: LEAD_ID,
					listId: ' ',
					listFields: { value: 10 },
				},
				[],
			),
		).rejects.toThrow('List is required');
	});

	it('points a 0.2.x Move to Stage workflow to Update in List', async () => {
		const { ctx } = createExecuteContext({
			params: { resource: 'lead', operation: 'moveToStage', leadId: LEAD_ID, stageId: 's2' },
		});
		const error = await new DattaCrm().execute.call(ctx).catch((e: unknown) => e);

		expect(error).toMatchObject({
			message: 'Unknown lead operation "moveToStage"',
			description: 'Stages now belong to each list: use the "Update in List" operation.',
		});
	});
});

describe('Datta CRM node', () => {
	const description = new DattaCrm().description;

	it('rejects an unknown resource', async () => {
		await expect(run({ resource: 'nope', operation: 'x' }, [])).rejects.toThrow(
			'Unknown resource "nope"',
		);
	});

	it('registers every resource, each with an operation property', () => {
		const resources = [
			'adEntity',
			'adMetric',
			'automation',
			'customField',
			'emailCampaign',
			'folder',
			'form',
			'lead',
			'list',
			'lossReason',
			'report',
			'sale',
		];
		const resource = description.properties.find((p) => p.name === 'resource');
		expect(resource?.options?.map((o) => (o as { value: string }).value)).toEqual(resources);
		for (const value of resources) {
			const operation = description.properties.find(
				(p) => p.name === 'operation' && p.displayOptions?.show?.resource?.includes(value),
			);
			expect(operation, `operation for ${value}`).toBeDefined();
		}
	});

	it('only references loadOptions methods that exist', () => {
		const methods = Object.keys(new DattaCrm().methods.loadOptions);
		const referenced = new Set<string>();
		const visit = (properties: INodeProperties[]) => {
			for (const property of properties) {
				const method = property.typeOptions?.loadOptionsMethod;
				if (method) referenced.add(method);
				for (const option of property.options ?? []) {
					if ('values' in option) visit(option.values as INodeProperties[]);
				}
			}
		};
		visit(description.properties);

		expect(referenced.size).toBeGreaterThan(0);
		for (const method of referenced) expect(methods).toContain(method);
	});
});
