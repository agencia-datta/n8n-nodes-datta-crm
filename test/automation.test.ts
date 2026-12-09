import { describe, expect, it } from 'vitest';
import { DattaCrm } from '../nodes/DattaCrm/DattaCrm.node';
import { getAutomations } from '../nodes/DattaCrm/shared/loadOptions';
import {
	createExecuteContext,
	createLoadOptionsContext,
	ok,
	page,
	type Params,
	type QueuedResponse,
} from './helpers';

const BASE = 'https://crm.example.com/api/v1';
const ID = '6f1c1a8e-2b7d-4c1e-9a55-0d2f3c4b5a61';

const definition = {
	version: 2,
	nodes: [
		{ id: 'trigger_0', type: 'trigger', event: 'sale.paid' },
		{ id: 'tag_1', type: 'action', action: 'tag.apply', config: { tag: 'Cliente' } },
	],
	edges: [{ from: 'trigger_0', to: 'tag_1' }],
};

const automation = { id: ID, name: 'Tag de cliente', status: 'draft', definition };

async function run(params: Params, responses: QueuedResponse[]) {
	const { ctx, request } = createExecuteContext({ params, responses });
	const result = await new DattaCrm().execute.call(ctx);
	return { items: result[0], calls: request.mock.calls.map((call) => call[1]) };
}

describe('Automation', () => {
	it('Create posts the name, the parsed definition and the status', async () => {
		const { items, calls } = await run(
			{
				resource: 'automation',
				operation: 'create',
				name: ' Tag de cliente ',
				definition: JSON.stringify(definition),
				status: 'active',
			},
			[ok(automation, undefined, 201)],
		);

		expect(calls[0]).toMatchObject({ method: 'POST', url: `${BASE}/automations` });
		expect(calls[0].body).toEqual({ name: 'Tag de cliente', definition, status: 'active' });
		expect(items[0].json).toEqual(automation);
	});

	it('Create accepts the definition as an object from an expression', async () => {
		const { calls } = await run(
			{ resource: 'automation', operation: 'create', name: 'A', definition, status: 'draft' },
			[ok(automation)],
		);

		expect(calls[0].body).toMatchObject({ definition, status: 'draft' });
	});

	it('Create fails on a definition that is not a JSON object', async () => {
		await expect(
			run({ resource: 'automation', operation: 'create', name: 'A', definition: '[1]' }, []),
		).rejects.toThrow('"Definition" must be a JSON object');
		await expect(
			run({ resource: 'automation', operation: 'create', name: 'A', definition: '{oops' }, []),
		).rejects.toThrow('"Definition" is not valid JSON');
	});

	it('Update patches only the chosen fields', async () => {
		const { calls } = await run(
			{
				resource: 'automation',
				operation: 'update',
				automationId: ID,
				updateFields: { name: ' Novo nome ', definition: JSON.stringify(definition) },
			},
			[ok(automation)],
		);

		expect(calls[0]).toMatchObject({ method: 'PATCH', url: `${BASE}/automations/${ID}` });
		expect(calls[0].body).toEqual({ name: 'Novo nome', definition });
	});

	it('Update without fields fails before calling the API', async () => {
		await expect(
			run({ resource: 'automation', operation: 'update', automationId: ID, updateFields: {} }, []),
		).rejects.toThrow('Choose at least one field to update');
	});

	it('Activate and Pause patch the status', async () => {
		const activate = await run(
			{ resource: 'automation', operation: 'activate', automationId: ID },
			[ok({ ...automation, status: 'active' })],
		);
		const pause = await run({ resource: 'automation', operation: 'pause', automationId: ID }, [
			ok({ ...automation, status: 'paused' }),
		]);

		expect(activate.calls[0]).toMatchObject({ method: 'PATCH', body: { status: 'active' } });
		expect(pause.calls[0]).toMatchObject({ method: 'PATCH', body: { status: 'paused' } });
	});

	it('Delete, Get, Get Builder Options and Get WhatsApp Senders call their endpoints', async () => {
		const del = await run({ resource: 'automation', operation: 'delete', automationId: ID }, [
			ok({ deleted: true, id: ID }),
		]);
		const get = await run({ resource: 'automation', operation: 'get', automationId: ID }, [
			ok(automation),
		]);
		const options = await run({ resource: 'automation', operation: 'getBuilderOptions' }, [
			ok({ triggers: [], actions: [] }),
		]);
		const senders = await run({ resource: 'automation', operation: 'getWhatsappSenders' }, [
			ok({ senders: [], templates: {} }),
		]);

		expect(del.calls[0]).toMatchObject({ method: 'DELETE', url: `${BASE}/automations/${ID}` });
		expect(get.calls[0]).toMatchObject({ method: 'GET', url: `${BASE}/automations/${ID}` });
		expect(options.calls[0]).toMatchObject({ url: `${BASE}/automations/trigger-options` });
		expect(senders.calls[0]).toMatchObject({ url: `${BASE}/automations/whatsapp-senders` });
		expect(options.items[0].json).toEqual({ triggers: [], actions: [] });
	});

	it('Get Many sends the filters and follows the cursor up to the limit', async () => {
		const { items, calls } = await run(
			{
				resource: 'automation',
				operation: 'getAll',
				returnAll: false,
				limit: 3,
				filters: { status: 'active', trigger: ' sale.paid ' },
			},
			[page([automation, automation], 'c2'), page([automation, automation], null)],
		);

		expect(calls[0]).toMatchObject({ method: 'GET', url: `${BASE}/automations` });
		expect(calls[0].qs).toMatchObject({ status: 'active', trigger: 'sale.paid' });
		expect(calls[1].qs).toMatchObject({ cursor: 'c2' });
		expect(items).toHaveLength(3);
	});

	it('the automation picker lists name and status', async () => {
		const { ctx } = createLoadOptionsContext({
			responses: [
				page([automation, { ...automation, id: 'b', name: 'Outra', status: 'active' }], null),
			],
		});

		expect(await getAutomations.call(ctx)).toEqual([
			{ name: 'Tag de cliente (draft)', value: ID },
			{ name: 'Outra (active)', value: 'b' },
		]);
	});
});
