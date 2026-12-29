import { NodeApiError, NodeOperationError, type INodeProperties, type INodePropertyOptions } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import { DattaCrm } from '../nodes/DattaCrm/DattaCrm.node';
import { apiError, createExecuteContext, ok, type Params } from './helpers';

const ID = '44444444-4444-4444-8444-444444444444';
const { properties } = new DattaCrm().description;

function shown(resource: string, name: string, operation: string): INodeProperties[] {
	return properties.filter(
		(p) =>
			p.name === name &&
			p.displayOptions?.show?.resource?.includes(resource) &&
			(p.displayOptions.show.operation?.includes(operation) ?? true),
	);
}

function values(options: unknown): unknown[] {
	return (options as INodePropertyOptions[]).map((o) => o.value);
}

function child(collection: INodeProperties, name: string): INodeProperties {
	return (collection.options as INodeProperties[]).find((p) => p.name === name)!;
}

describe('Operations that are now done only inside Datta CRM', () => {
	it.each([
		['emailCampaign', 'send', 'Send'],
		['emailCampaign', 'sendTest', 'Send Test'],
		['emailCampaign', 'resume', 'Resume'],
		['emailCampaign', 'cancel', 'Cancel'],
		['automation', 'delete', 'Delete'],
	])('%s %s is not offered, and a saved workflow fails clearly', async (resource, operation, label) => {
		const operations = properties.find(
			(p) => p.name === 'operation' && p.displayOptions?.show?.resource?.includes(resource),
		)!;
		expect(values(operations.options)).not.toContain(operation);

		const { ctx, request } = createExecuteContext({ params: { resource, operation } });
		const failure = await new DattaCrm().execute.call(ctx).catch((error: unknown) => error);

		expect(failure).toBeInstanceOf(NodeOperationError);
		expect((failure as NodeOperationError).message).toBe(
			`"${label}" was removed from this node: this action is now done inside Datta CRM`,
		);
		expect((failure as NodeOperationError).description).toContain('https://dattacrm.com.br/');
		expect(request).not.toHaveBeenCalled();
	});

	it('Continue On Fail keeps the explanation on the item', async () => {
		const { ctx } = createExecuteContext({
			params: { resource: 'automation', operation: 'delete' },
			continueOnFail: true,
		});
		const [items] = await new DattaCrm().execute.call(ctx);

		expect(items[0].json.error).toContain('inside Datta CRM');
		expect(items[0].json.description).toContain('Pause');
	});

	it('no field is left showing for a removed operation', () => {
		const removed = ['send', 'sendTest', 'resume', 'cancel', 'delete'];
		for (const property of properties) {
			const { resource, operation } = property.displayOptions?.show ?? {};
			if (!resource?.some((r) => r === 'emailCampaign' || r === 'automation')) continue;
			expect((operation ?? []).filter((o) => removed.includes(o as string))).toEqual([]);
		}
	});
});

describe('Options the API refuses', () => {
	it('Automation Create and Update do not offer the Active status, but keep Paused', () => {
		const create = shown('automation', 'status', 'create')[0];
		const update = child(shown('automation', 'updateFields', 'update')[0], 'status');

		expect(values(create.options)).toEqual(['draft', 'paused']);
		expect(create.default).toBe('draft');
		expect(values(update.options)).toEqual(['draft', 'paused']);
		expect(update.default).toBe('paused');
	});

	it('Automation Get Many still filters by Active', () => {
		const filters = shown('automation', 'filters', 'getAll')[0];
		expect(values(child(filters, 'status').options)).toContain('active');
	});

	it('Create Form no longer publishes by default', () => {
		const extra = shown('form', 'additionalFields', 'create')[0];
		expect(child(extra, 'isActive').default).toBe(false);
	});
});

describe('crm_only answers', () => {
	const message = 'Pela API o formulário fica em rascunho. Para publicar, abra no CRM.';
	const url = `https://dattacrm.com.br/forms/${ID}`;
	const refusal = () => apiError(403, 'crm_only', message, { details: { url } });
	const params: Params = { resource: 'form', operation: 'activate', formId: ID };

	it('shows the CRM message and the address of the screen', async () => {
		const { ctx } = createExecuteContext({ params, responses: [refusal()] });
		const failure = await new DattaCrm().execute.call(ctx).catch((error: unknown) => error);

		expect(failure).toBeInstanceOf(NodeApiError);
		expect((failure as NodeApiError).message).toBe(message);
		expect((failure as NodeApiError).description).toContain('code: crm_only');
		expect((failure as NodeApiError).description).toContain(`Open in Datta CRM: ${url}`);
	});

	it('keeps both with Continue On Fail', async () => {
		const { ctx } = createExecuteContext({ params, responses: [refusal()], continueOnFail: true });
		const [items] = await new DattaCrm().execute.call(ctx);

		expect(items[0].json.error).toBe(message);
		expect(items[0].json.description).toContain(url);
	});

	it.each([
		['another error code', 'conflict', url],
		['another domain', 'crm_only', 'https://evil.example.com/forms'],
		['a look-alike domain', 'crm_only', 'https://dattacrm.com.br.evil.example.com/forms'],
	])('does not show the address with %s', async (_label, code, address) => {
		const { ctx } = createExecuteContext({
			params,
			responses: [apiError(403, code, message, { details: { url: address } })],
		});
		const failure = await new DattaCrm().execute.call(ctx).catch((error: unknown) => error);

		expect((failure as NodeApiError).description).not.toContain('Open in Datta CRM');
		expect((failure as NodeApiError).description).not.toContain(address);
	});

	it('Pause still works', async () => {
		const { ctx, request } = createExecuteContext({
			params: { resource: 'emailCampaign', operation: 'pause', campaignId: ID },
			responses: [ok({ state: 'paused' })],
		});
		await new DattaCrm().execute.call(ctx);

		expect(request.mock.calls[0][1]).toMatchObject({ method: 'POST' });
	});
});
