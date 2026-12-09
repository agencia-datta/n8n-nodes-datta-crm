import { describe, expect, it } from 'vitest';
import { DattaCrm } from '../nodes/DattaCrm/DattaCrm.node';
import { apiError, createExecuteContext, ok, page, type Params } from './helpers';

const API = 'https://crm.example.com/api/v1';
const LEAD_ID = '11111111-1111-4111-8111-111111111111';
const FORM_ID = '22222222-2222-4222-8222-222222222222';
const CAMPAIGN_ID = '33333333-3333-4333-8333-333333333333';

type Options = Parameters<typeof createExecuteContext>[0];

async function run(params: Params | Params[], responses: NonNullable<Options>['responses']) {
	const { ctx, request } = createExecuteContext({ params, responses });
	const result = await new DattaCrm().execute.call(ctx);
	const calls = request.mock.calls.map((call) => call[1]);
	return { items: result[0], calls };
}

describe('Ad Metric: Get Many', () => {
	const base = { resource: 'adMetric', operation: 'getAll', since: '2026-11-01', until: '2026-11-30' };

	it('sends since, until and the filters, with 500 per page', async () => {
		const { items, calls } = await run(
			{ ...base, returnAll: true, filters: { platform: 'meta', campaignId: ' c1 ' } },
			[page([{ adId: 'a' }], 'next'), page([{ adId: 'b' }], null)],
		);
		expect(calls).toHaveLength(2);
		expect(calls[0]).toMatchObject({ method: 'GET', url: `${API}/ad-metrics` });
		expect(calls[0].qs).toEqual({
			since: '2026-11-01',
			until: '2026-11-30',
			platform: 'meta',
			campaignId: 'c1',
			limit: 500,
		});
		expect(calls[1].qs.cursor).toBe('next');
		expect(items.map((item) => item.json)).toEqual([{ adId: 'a' }, { adId: 'b' }]);
	});

	it('Limit stops the paging and trims the list', async () => {
		const { items, calls } = await run({ ...base, returnAll: false, limit: 2, filters: {} }, [
			page([{ adId: 'a' }, { adId: 'b' }, { adId: 'c' }], 'next'),
		]);
		expect(calls).toHaveLength(1);
		expect(calls[0].qs).toEqual({ since: '2026-11-01', until: '2026-11-30', limit: 2 });
		expect(items).toHaveLength(2);
	});

	it('rejects a date that is not YYYY-MM-DD before calling the API', async () => {
		await expect(
			run({ ...base, since: 'yesterday', returnAll: true, filters: {} }, []),
		).rejects.toThrow('"Start Date" must be a date as YYYY-MM-DD');
	});
});

describe('Ad Entity: Get Many', () => {
	it('sends platform and level', async () => {
		const { items, calls } = await run(
			{
				resource: 'adEntity',
				operation: 'getAll',
				returnAll: true,
				filters: { platform: 'google', level: 'adset' },
			},
			[page([{ entityId: '1' }], null)],
		);
		expect(calls[0]).toMatchObject({ method: 'GET', url: `${API}/ad-entities` });
		expect(calls[0].qs).toEqual({ platform: 'google', level: 'adset', limit: 500 });
		expect(items.map((item) => item.json)).toEqual([{ entityId: '1' }]);
	});
});

describe('Lead: activities and notes', () => {
	it('Get Activities pages /leads/{id}/activities', async () => {
		const { items, calls } = await run(
			{ resource: 'lead', operation: 'getActivities', leadId: LEAD_ID, returnAll: true },
			[page([{ id: 'a1' }], 'c2'), page([{ id: 'a2' }], null)],
		);
		expect(calls[0]).toMatchObject({
			method: 'GET',
			url: `${API}/leads/${LEAD_ID}/activities`,
		});
		expect(calls[0].qs).toEqual({ limit: 200 });
		expect(calls[1].qs).toEqual({ limit: 200, cursor: 'c2' });
		expect(items).toHaveLength(2);
	});

	it('Get Notes honors Limit', async () => {
		const { items, calls } = await run(
			{ resource: 'lead', operation: 'getNotes', leadId: LEAD_ID, returnAll: false, limit: 1 },
			[page([{ id: 'n1' }], null)],
		);
		expect(calls[0]).toMatchObject({ method: 'GET', url: `${API}/leads/${LEAD_ID}/notes` });
		expect(calls[0].qs).toEqual({ limit: 1 });
		expect(items).toHaveLength(1);
	});

	it('Create Note posts body and kind', async () => {
		const { items, calls } = await run(
			{
				resource: 'lead',
				operation: 'createNote',
				leadId: LEAD_ID,
				noteBody: ' Called the lead ',
				noteKind: 'call',
			},
			[ok({ id: 'n1' }, undefined, 201)],
		);
		expect(calls[0]).toMatchObject({ method: 'POST', url: `${API}/leads/${LEAD_ID}/notes` });
		expect(calls[0].body).toEqual({ body: 'Called the lead', kind: 'call' });
		expect(items.map((item) => item.json)).toEqual([{ id: 'n1' }]);
	});

	it('Create Note needs a text and a lead ID', async () => {
		await expect(
			run({ resource: 'lead', operation: 'createNote', leadId: LEAD_ID, noteBody: ' ', noteKind: 'note' }, []),
		).rejects.toThrow('Note is required');
		await expect(
			run({ resource: 'lead', operation: 'getNotes', leadId: '', returnAll: true }, []),
		).rejects.toThrow('Lead ID is required');
	});
});

describe('Form: Get Submissions', () => {
	it('sends status and since (as UTC ISO) to /forms/{id}/submissions', async () => {
		const { calls } = await run(
			{
				resource: 'form',
				operation: 'getSubmissions',
				formId: FORM_ID,
				returnAll: true,
				filters: { status: 'incomplete', since: '2026-12-01T10:00:00Z' },
			},
			[page([{ id: 's1' }], null)],
		);
		expect(calls[0]).toMatchObject({ method: 'GET', url: `${API}/forms/${FORM_ID}/submissions` });
		expect(calls[0].qs).toEqual({
			status: 'incomplete',
			since: '2026-12-01T10:00:00.000Z',
			limit: 200,
		});
	});

	it('works without filters', async () => {
		const { calls } = await run(
			{ resource: 'form', operation: 'getSubmissions', formId: FORM_ID, returnAll: false, limit: 5, filters: {} },
			[page([], null)],
		);
		expect(calls[0].qs).toEqual({ limit: 5 });
	});
});

describe('Email Campaign: send and control', () => {
	const base = { resource: 'emailCampaign', campaignId: CAMPAIGN_ID };

	it('Send without Send At posts an empty body (sends now)', async () => {
		const { calls } = await run({ ...base, operation: 'send', sendAt: '' }, [ok({ state: 'scheduled' })]);
		expect(calls[0]).toMatchObject({
			method: 'POST',
			url: `${API}/email-campaigns/${CAMPAIGN_ID}/send`,
		});
		expect(calls[0].body).toEqual({});
	});

	it('Send with Send At posts the ISO instant', async () => {
		const { calls } = await run({ ...base, operation: 'send', sendAt: '2026-12-10T09:00:00-03:00' }, [
			ok({ state: 'scheduled' }),
		]);
		expect(calls[0].body).toEqual({ sendAt: '2026-12-10T12:00:00.000Z' });
	});

	it('Send Test posts the address', async () => {
		const { calls } = await run({ ...base, operation: 'sendTest', testTo: ' me@example.com ' }, [
			ok({ sent: true }),
		]);
		expect(calls[0]).toMatchObject({
			method: 'POST',
			url: `${API}/email-campaigns/${CAMPAIGN_ID}/test`,
		});
		expect(calls[0].body).toEqual({ to: 'me@example.com' });
	});

	it.each(['pause', 'resume', 'cancel'])('%s posts without a body', async (operation) => {
		const { calls } = await run({ ...base, operation }, [ok({ state: operation })]);
		expect(calls[0]).toMatchObject({
			method: 'POST',
			url: `${API}/email-campaigns/${CAMPAIGN_ID}/${operation}`,
		});
		expect(calls[0].body).toBeUndefined();
	});

	it('shows the conflict of the API', async () => {
		await expect(
			run({ ...base, operation: 'send', sendAt: '' }, [
				apiError(409, 'conflict', 'A campanha já saiu do rascunho.'),
			]),
		).rejects.toThrow('A campanha já saiu do rascunho.');
	});
});

describe('Report: new reports', () => {
	const period = { startDate: '2026-11-01', endDate: '2026-11-30' };
	const report = (operation: string, extra: Params = {}) => ({
		resource: 'report',
		operation,
		additionalParameters: '{}',
		...extra,
	});

	it('Get Performance sends de, ate, nivel and the filters', async () => {
		const data = { linhas: [{ nome: 'A' }] };
		const { items, calls } = await run(
			report('getPerformance', {
				...period,
				performanceLevel: 'campaign',
				filters: {
					plataforma: 'meta',
					comparar: true,
					ordenarPor: 'roas',
					ordem: 'asc',
					campanhas: 'A, B',
					nome: '{"texto":"x"}',
					funil: 'Launch',
				},
			}),
			[ok(data)],
		);
		expect(calls[0]).toMatchObject({ method: 'GET', url: `${API}/reports/performance` });
		expect(calls[0].qs).toEqual({
			de: '2026-11-01',
			ate: '2026-11-30',
			nivel: 'campaign',
			plataforma: 'meta',
			comparar: 'true',
			ordenarPor: 'roas',
			ordem: 'asc',
			campanhas: ['A', 'B'],
			nome: '{"texto":"x"}',
			funil: 'Launch',
		});
		expect(items.map((item) => item.json)).toEqual([data]);
	});

	it('a JSON array keeps a name with a comma', async () => {
		const { calls } = await run(
			report('getPerformance', {
				...period,
				performanceLevel: 'total',
				filters: { anuncios: '["Ad, one","Ad two"]' },
			}),
			[ok({})],
		);
		expect(calls[0].qs.anuncios).toEqual(['Ad, one', 'Ad two']);
	});

	it('Additional Parameters add parameters but never override a field', async () => {
		const { calls } = await run(
			report('getPerformance', {
				...period,
				performanceLevel: 'ad',
				filters: {},
				additionalParameters: JSON.stringify({
					nivel: 'day',
					comparar: false,
					campanhas: ['A', 'B'],
					nome: { texto: 'x', operador: 'contem' },
					funil: '',
				}),
			}),
			[ok({})],
		);
		expect(calls[0].qs).toEqual({
			de: '2026-11-01',
			ate: '2026-11-30',
			nivel: 'ad',
			comparar: 'false',
			campanhas: ['A', 'B'],
			nome: '{"texto":"x","operador":"contem"}',
		});
	});

	it('rejects Additional Parameters that are not a JSON object', async () => {
		await expect(
			run(report('getEmail', { ...period, additionalParameters: '[1]' }), []),
		).rejects.toThrow('"Additional Parameters" must be a JSON object');
	});

	it('Get Performance Detail sends pai (JSON text) and filho', async () => {
		const { calls } = await run(
			report('getPerformanceDetail', {
				...period,
				performanceParent: '{"nivel":"campaign","nome":"A"}',
				performanceChild: 'ad',
				filters: { funil: 'todos' },
			}),
			[ok({})],
		);
		expect(calls[0].url).toBe(`${API}/reports/performance-detail`);
		expect(calls[0].qs).toEqual({
			de: '2026-11-01',
			ate: '2026-11-30',
			pai: '{"nivel":"campaign","nome":"A"}',
			filho: 'ad',
			funil: 'todos',
		});
	});

	it('Get Audiences sends por', async () => {
		const { calls } = await run(
			report('getAudiences', { ...period, audienceGroup: 'Temperatura', filters: {} }),
			[ok({})],
		);
		expect(calls[0].url).toBe(`${API}/reports/audiences`);
		expect(calls[0].qs).toEqual({ de: '2026-11-01', ate: '2026-11-30', por: 'Temperatura' });
	});

	it('Get Content sends nivel and ordem', async () => {
		const { calls } = await run(
			report('getContent', { ...period, contentLevel: 'ad', filters: { ordem: 'desc' } }),
			[ok({})],
		);
		expect(calls[0].url).toBe(`${API}/reports/content`);
		expect(calls[0].qs).toMatchObject({ nivel: 'ad', ordem: 'desc' });
	});

	it.each([
		['getAdStatus', 'ad-status'],
		['getTrafficStandards', 'traffic-standards'],
		['getAccountSummary', 'account-summary'],
	])('%s needs no parameter', async (operation, path) => {
		const { calls } = await run(report(operation), [ok({ ok: true })]);
		expect(calls[0]).toMatchObject({ method: 'GET', url: `${API}/reports/${path}` });
		expect(calls[0].qs).toEqual({});
	});

	it('Get Ad Items sends the search and the list of ids', async () => {
		const { calls } = await run(
			report('getAdItems', {
				filters: { texto: 'black', plataforma: 'meta', nivel: 'anuncio', estado: 'todos', ids: '1, 2' },
			}),
			[ok({})],
		);
		expect(calls[0].url).toBe(`${API}/reports/ad-items`);
		expect(calls[0].qs).toEqual({
			texto: 'black',
			plataforma: 'meta',
			nivel: 'anuncio',
			estado: 'todos',
			ids: ['1', '2'],
		});
	});

	it('Get Traffic Tasks sends the task id', async () => {
		const { calls } = await run(report('getTrafficTasks', { filters: { id: 't1' } }), [ok({})]);
		expect(calls[0].url).toBe(`${API}/reports/traffic-tasks`);
		expect(calls[0].qs).toEqual({ id: 't1' });
	});

	it('Get Leads Report sends por, porDia and the filters', async () => {
		const { calls } = await run(
			report('getLeads', {
				...period,
				filters: { por: 'utm_source', porDia: true, lista: 'L', tag: 'T', origem: 'Site' },
			}),
			[ok({})],
		);
		expect(calls[0].url).toBe(`${API}/reports/leads`);
		expect(calls[0].qs).toEqual({
			de: '2026-11-01',
			ate: '2026-11-30',
			por: 'utm_source',
			porDia: 'true',
			lista: 'L',
			tag: 'T',
			origem: 'Site',
		});
	});

	it('Get Sales Report sends lists and booleans', async () => {
		const { calls } = await run(
			report('getSales', {
				...period,
				filters: {
					por: 'product',
					status: 'paid',
					situacao: 'paid',
					gateway: 'hotmart',
					tags: 'a,b',
					semTags: 'c',
					produtos: 'P1',
					comLead: 'false',
					comUtm: 'true',
				},
			}),
			[ok({})],
		);
		expect(calls[0].url).toBe(`${API}/reports/sales`);
		expect(calls[0].qs).toEqual({
			de: '2026-11-01',
			ate: '2026-11-30',
			por: 'product',
			status: 'paid',
			situacao: 'paid',
			gateway: 'hotmart',
			tags: ['a', 'b'],
			semTags: ['c'],
			produtos: ['P1'],
			comLead: 'false',
			comUtm: 'true',
		});
	});

	it('Get Sales List sends limite', async () => {
		const { calls } = await run(report('getSalesList', { ...period, filters: { limite: 20 } }), [
			ok({}),
		]);
		expect(calls[0].url).toBe(`${API}/reports/sales-list`);
		expect(calls[0].qs).toEqual({ de: '2026-11-01', ate: '2026-11-30', limite: 20 });
	});

	it('Get Lead Journey sends leadId and needs it', async () => {
		const { calls } = await run(report('getLeadJourney', { journeyLeadId: LEAD_ID }), [ok({})]);
		expect(calls[0].url).toBe(`${API}/reports/lead-journey`);
		expect(calls[0].qs).toEqual({ leadId: LEAD_ID });
		await expect(run(report('getLeadJourney', { journeyLeadId: ' ' }), [])).rejects.toThrow(
			'Lead ID is required',
		);
	});

	it('Get Email Report sends only the period', async () => {
		const { calls } = await run(report('getEmail', period), [ok({})]);
		expect(calls[0].url).toBe(`${API}/reports/email`);
		expect(calls[0].qs).toEqual({ de: '2026-11-01', ate: '2026-11-30' });
	});

	it('Get WhatsApp Groups Report sends lancamento', async () => {
		const { calls } = await run(
			report('getWhatsappGroups', { ...period, filters: { lancamento: 'Black' } }),
			[ok({})],
		);
		expect(calls[0].url).toBe(`${API}/reports/whatsapp-groups`);
		expect(calls[0].qs).toEqual({ de: '2026-11-01', ate: '2026-11-30', lancamento: 'Black' });
	});

	it('Get Site Report sends visao and agruparPor', async () => {
		const { calls } = await run(
			report('getSite', { ...period, siteView: 'origens', filters: { agruparPor: 'channel' } }),
			[ok({})],
		);
		expect(calls[0].url).toBe(`${API}/reports/site`);
		expect(calls[0].qs).toEqual({
			de: '2026-11-01',
			ate: '2026-11-30',
			visao: 'origens',
			agruparPor: 'channel',
		});
	});

	it('requires a valid period', async () => {
		await expect(
			run(report('getSite', { ...period, startDate: '', siteView: 'paginas' }), []),
		).rejects.toThrow('"Start Date" must be a date as YYYY-MM-DD');
	});
});

describe('node description', () => {
	const props = new DattaCrm().description.properties;
	const operationsOf = (resource: string) =>
		props
			.filter(
				(prop) =>
					prop.name === 'operation' &&
					(prop.displayOptions?.show?.resource as string[] | undefined)?.includes(resource),
			)
			.flatMap((prop) => (prop.options ?? []).map((option) => (option as { value: string }).value));

	it('lists the new resources and operations', () => {
		expect(operationsOf('adEntity')).toEqual(['getAll']);
		expect(operationsOf('adMetric')).toContain('getAll');
		expect(operationsOf('lead')).toEqual(
			expect.arrayContaining(['getActivities', 'getNotes', 'createNote']),
		);
		expect(operationsOf('form')).toContain('getSubmissions');
		expect(operationsOf('emailCampaign')).toEqual(
			expect.arrayContaining(['send', 'sendTest', 'pause', 'resume', 'cancel']),
		);
		expect(operationsOf('report')).toHaveLength(17);
	});

	it('is still usable as a tool and has the Ad Entity resource', () => {
		const description = new DattaCrm().description;
		expect(description.usableAsTool).toBe(true);
		const resource = props.find((prop) => prop.name === 'resource');
		expect(resource?.options).toContainEqual({ name: 'Ad Entity', value: 'adEntity' });
	});
});
