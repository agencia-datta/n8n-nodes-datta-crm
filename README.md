# n8n-nodes-datta-crm

[![npm version](https://img.shields.io/npm/v/n8n-nodes-datta-crm.svg)](https://www.npmjs.com/package/n8n-nodes-datta-crm)
[![npm downloads](https://img.shields.io/npm/dm/n8n-nodes-datta-crm.svg)](https://www.npmjs.com/package/n8n-nodes-datta-crm)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![n8n community node](https://img.shields.io/badge/n8n-community%20node-EA4B71.svg)](https://docs.n8n.io/integrations/community-nodes/)

n8n community nodes for **[Datta CRM](https://dattacrm.com.br/conheca)**, a multi-tenant CRM for Brazilian businesses and marketing agencies that puts leads, sales, lead capture and Meta, Google and LinkedIn ad results in one place, so each lead and each sale can be traced back to the ad that produced it.

The nodes wrap the Datta CRM public REST API (`/api/v1`, [OpenAPI spec](https://dattacrm.com.br/api/v1/openapi.json)) so an n8n workflow can read and write CRM data, and start the moment something happens in the CRM.

*Versão em português: [README.pt-BR.md](README.pt-BR.md)*

## What you can do

- **Leads**: create or update (matched by phone, then email), search, tag, move between lists and funnel stages, and attach click tracking (fbclid, gclid, ttclid, ctwa_clid, UTMs) to each capture.
- **Sales**: create or update sales from any payment gateway, idempotent by gateway + transaction ID, with buyer document, installments and sale tags.
- **Forms**: create, update, activate and deactivate capture forms.
- **Email drafts**: create and update email campaign drafts. The node never sends an email; a person reviews and schedules it in the CRM.
- **Ad metrics and reports**: push daily ad spend and results from Meta, Google, TikTok or LinkedIn, and read the weekly performance summary.
- **Real-time triggers**: start a workflow on CRM events such as `lead.created`, `lead.captured`, `form.submitted`, `sale.paid`, `sale.refunded` or `tag.added`, through HMAC-signed webhooks that the trigger registers and removes for you.

The package contains three parts:

- **Datta CRM API** credential
- **Datta CRM** node: actions for leads, lists, list folders, custom fields, loss reasons, sales, ad metrics, reports, forms and email campaign drafts
- **Datta CRM Trigger** node: starts a workflow when events happen in the CRM

Setup guide (Portuguese): <https://ajuda.dattacrm.com.br/integracoes/api/n8n/>

## Installation

In n8n: **Settings → Community Nodes → Install**, then enter `n8n-nodes-datta-crm`.

For a self-hosted instance you can also install it manually:

```sh
cd ~/.n8n/nodes
npm install n8n-nodes-datta-crm
```

Restart n8n afterwards. See the [n8n community nodes documentation](https://docs.n8n.io/integrations/community-nodes/installation/) for details.

## Credentials

1. In Datta CRM, open **Integrations → API** and create an API key. Each key belongs to one account. Keys can expire. Revoking a key (or letting it expire) also stops the webhooks that were created with it.
2. In n8n, create a **Datta CRM API** credential:

| Field    | Description                                                                                          |
| -------- | ---------------------------------------------------------------------------------------------------- |
| API Key  | The key you created.                                                                                 |
| Base URL | Defaults to `https://dattacrm.com.br`. Only change it if you were given a different address. |

The credential test calls `GET /api/v1/me`.

## Example workflow

**Tag paying customers and hand them to the team.**

1. **Datta CRM Trigger**: event `sale.paid`, optionally filtered by product. The trigger registers a signed webhook in the CRM when the workflow is activated and verifies `x-crm-signature` on every delivery.
2. **Datta CRM** → Lead → **Add Tags**: add the tag `customer` to the buyer. Leave **Ignore Changes Made by This API Key** on in the trigger, so this write does not fire the workflow again.
3. **Datta CRM** → Lead → **Update in List**: move the lead to the "Won" stage of your sales list. This runs the same automations and webhooks as moving the card on the board.
4. Any n8n node (Slack, email, Google Sheets) to notify the team, using the sale data from the trigger payload.

Other common patterns:

- A landing page or quiz tool posts to an n8n Webhook → **Lead → Create or Update** with the list, UTMs and click IDs, so the lead is attributed to the ad that brought it.
- A Schedule Trigger reads yesterday's results from an ads API → **Ad Metric → Send**, so the CRM can show cost per lead and ROAS by ad.

## Reference

### Datta CRM node

| Resource       | Operations                                                                                                      |
| -------------- | --------------------------------------------------------------------------------------------------------------- |
| Lead           | Create or Update, Get, Get Many, Update, Update in List, Add Tags, Remove Tags, Add to Lists, Remove From Lists, Get Activities, Get Notes, Create Note |
| List           | Create, Get Many, Get Stages                                                                                    |
| Folder         | Get Many                                                                                                        |
| Custom Field   | Create, Get Many                                                                                                |
| Loss Reason    | Get Many                                                                                                        |
| Sale           | Create or Update, Get, Get Many, Update                                                                         |
| Ad Metric      | Send, Get Many                                                                                                  |
| Ad Entity      | Get Many                                                                                                        |
| Report         | Get Weekly Summary, Get Performance, Get Performance Detail, Get Audiences, Get Content, Get Ad Status, Get Ad Items, Get Traffic Standards, Get Traffic Tasks, Get Leads Report, Get Sales Report, Get Sales List, Get Lead Journey, Get Email Report, Get WhatsApp Groups Report, Get Site Report, Get Account Summary |
| Form           | Create, Get, Get Many, Get Submissions, Update, Activate, Deactivate                                            |
| Email Campaign | Create Draft, Get, Get Many, Update Draft, Send, Send Test, Pause, Resume, Cancel                               |
| Automation     | Create, Get, Get Many, Update, Activate, Pause, Delete, Get Builder Options, Get WhatsApp Senders               |

Stages (shown as "folder / list / stage", or only the stages of the chosen list), loss reasons, tags, lists (shown as "folder / list"), list folders (shown as "origin / folder"), forms, automations, members, custom fields and webhook events are loaded from your account, so you pick them from dropdowns. You can also pass IDs with an expression.

#### Behaviour notes

- **Leads are organised as origin → folder → list.** Every list lives in a folder, and the folder sets the origin of its lists (Site, WhatsApp or Instagram). There is no default list.
- **Funnel per list.** Lists of WhatsApp and Instagram have a funnel: their own stages (active, won or lost). Lists of Site have none. A lead has a stage, a value and a loss reason in each list with a funnel. List (Get Many) returns `hasFunnel` and `stages`; List (Get Stages) returns the stages of one list.
- **Update in List (Lead)** changes the stage, the value or the loss reason of a lead in one of its lists, and runs the same automations and webhooks as the board. Moving to a lost stage needs a loss reason (`loss_reason_required`). A stage of another list returns `stage_not_in_list`, a list without a funnel returns `list_has_no_funnel`, and a lead outside the list returns `not_found`.
- **Create (List)** takes a folder. The folder can be left empty only when the chosen origin (Site by default) has exactly one folder; with no folder or several, the CRM returns `folder_required`. Folder (Get Many) returns the folders of every origin.
- **Create or Update (Lead)** matches by phone, then email, and needs at least one of them. If the lead already exists, only its empty fields are filled, and tags and lists are merged. Stage and value are not set here: use Update in List. The Create Only mode returns an existing lead untouched. The result contains the lead and whether it was created or matched. A new lead needs a list: choose one in **List Names or IDs**, otherwise the CRM returns `list_required`; the list always comes from the node, never from the API key. The lead takes the origin of its first list; **Source** is ignored by the CRM. An existing lead is accepted without a list. Each accepted delivery records a capture in the lead's journey. **Captured At** (Additional Fields) sets when the lead was captured in the source tool (without it, the time of arrival is used; more than 5 minutes in the future returns 400), and **Event ID** (1 to 200 characters) is the ID of the delivery in the source tool: resending the same ID for the same lead does not record another capture. A Captured At without a time zone is read in the workflow time zone. The **Tracking** collection (Additional Fields) sends the click and page tracking of the delivery: Facebook, Google, TikTok and Click to WhatsApp click IDs, the ad source ID, the page URL and the referrer; **UTM** also has the campaign **ID** (`utm_id`). On an existing lead, a filled tracking value replaces the previous one.
- **Update (Lead)** overwrites the fields you set. You must set at least one. Add Tags, Remove Tags, Add to Lists and Remove From Lists change only that part of the lead. Tags are identified by name.
- **Custom fields** are chosen by key. Values are converted to the type the CRM defines for each field: number, yes/no (`true`/`false`, `1`/`0`, `yes`/`no`), multiple choice (comma-separated values) or text. An invalid number or yes/no value fails the item with a clear message. To use a key that is not in the dropdown yet, set **Field Name or ID** with an expression.
- **Create (Custom Field)** creates a custom field of leads: **Name**, **Type** (text, number, date, select, multi select or yes/no), **Options** for select types (comma-separated) and an optional **Key** (letters without accents, numbers and underscores, up to 40 characters, saved in lowercase; derived from the name when empty). It is idempotent by key, case-insensitively: when the key exists with the same type, the field is returned unchanged with `result: matched`; with another type, the CRM returns `conflict`. Native keys (`name`, `email`, `phone`, `company`, `address`, `notes`) are refused. Needs a read and write key.
- **Create Missing Custom Fields** (Additional Fields of Create or Update (Lead), off by default) creates as text fields, named after their keys, the keys of **Custom Fields** that do not exist in the account yet, before sending the lead. A key the CRM refuses fails the item and the lead is not sent. Rename the field or change its type later in the CRM.
- **Send (Ad Metric)** sends daily ad metrics (`POST /ad-metrics`) of one **Platform** (Meta, Google, TikTok or LinkedIn). With **Records** set to **Use Input Items**, every input item is a record already in camelCase: `date` (YYYY-MM-DD) and `adId` are required; optional are `accountId`, `accountName`, `campaignId`, `campaignName`, `adsetId`, `adsetName`, `adName`, `adStatus`, `adUrl`, `adThumbnail`, `spend`, `impressions`, `reach`, `clicks`, `pageViews`, `platformLeads`, `checkouts`, `platformPurchases`, `platformRevenue`, `messagingStarted`, `currency` and `extra` (an object). With **JSON**, write the list of records in the node. The records go in batches of up to 500 (**Batch Size**) and the node returns one item per batch with `{ "upserted": n }`. A record of the same day and ad is updated, so a resend does not duplicate. A validation error returns the API message and tells which batch failed. Needs a read and write key.
- **Get (Lead)** can search by lead ID, email or phone. When searching by email or phone it returns the first match, or no item when nothing matches.
- **Get Many** has Return All and Limit. With Return All the node follows the API cursor until there are no more results. Lists and Folders (Get Many) are not paginated by the API.
- **Get Many (Lead)** filters: email, phone, tag, list, stage, origin, **Captured Since**, **Updated Since** and **Include Hidden**. **Captured Since** (`capturedSince`) returns leads that signed up at or after the date: every sign-up counts (form, integration, import), and a lead without a sign-up record counts by its sign-up date. **Updated Since** (`updatedSince`) returns leads changed at or after the date, so any edit or bulk update brings the lead back: use Captured Since to find new sign-ups.
- **Get Many (Sale)** filters: status, gateway, transaction ID, lead ID, **Occurred Since** and **Tags**. Occurred Since uses the sale date (`occurredAt`), not when the sale entered the CRM, and leaves out sales without a date. Tags returns sales with any of the given sale tags (comma-separated).
- **Dates** without a time zone (what date pickers give) are read in the workflow time zone (Settings → Timezone). A value with an explicit zone or offset, such as `2026-10-20T10:00:00Z`, keeps it.
- **Create or Update (Sale)** matches an existing sale by gateway and transaction ID (the gateway defaults to `api`) and updates only the fields you send. **Update (Sale)** cannot change the gateway or transaction ID. Create or Update takes **Tags** (only adds) and **Ad ID**; Update takes **Add Tags**, **Remove Tags** and **Ad ID**. Sale tags are a catalog separate from lead tags. **Financial Details** carries the gateway panel numbers; **Charge Number** (`mirror.chargeNumber`, 1 to 1000) tells the sale (1) from an installment or renewal (2 or more): the account's automatic "Parcela ou renovação" sale tag reads it and keeps those charges in the revenue but out of the number of sales (`excludedFromSalesCount` in the output). **Buyer → Document** (`buyer.document`) carries the buyer's CPF or CNPJ: it is saved on the sale, fills the lead's CPF or CNPJ field when empty and, on a sale without email and phone, links the sale to the lead that already has that document.
- **Get Weekly Summary (Report)** reads `GET /reports/weekly-summary`: the totals of a period (ad spend, sign-ups, sales, revenue, MQL/SQL and each qualification level) for the whole account (`total`) and for each funnel (`funnels`), by the same rules as the Performance screen. **Start Date** and **End Date** (YYYY-MM-DD, both included, up to 366 days) go as `de` and `ate`; **Options** has **Timezone** (default America/Sao_Paulo) and **Funnels** (names separated by commas, sent as `funis`). The node returns the API response unchanged. Any key works, including read-only.
- **Forms**: Create takes the questions as a JSON array. Update takes a JSON object with only the fields to change. Activate and Deactivate turn the form on or off.
- **Automations**: Create takes the **Name**, the **Definition** (the whole flow as a v2 graph: `{"version": 2, "nodes": [...], "edges": [...]}`) and the **Status** (default Draft). Update takes only the fields to change, and a new Definition replaces the whole flow. Activate and Pause change only the status; activating runs the same check as the editor and fails with `invalid_flow` when a step is incomplete or points to something outside the account. **Get Builder Options** (`GET /automations/trigger-options`) returns the trigger events, filter paths, action types with their `config` fields, stages, lists and tags to build a flow; **Get WhatsApp Senders** returns the WhatsApp numbers (`instanceId`) and the templates of the official connections. Delete also deletes the run history; to stop the runs only, use Pause. Needs a read and write key.
- **Get Many (Ad Metric)** reads `GET /ad-metrics`: the daily metrics saved in the account, one row per day, platform and ad. **Start Date** and **End Date** (YYYY-MM-DD, both included, at most 93 days apart) go as `since` and `until`; **Filters** has **Platform** and **Campaign ID**. It has Return All and Limit and pages 500 rows at a time. Each plan keeps the media only inside its own window (Starter 3 months, Pro 6, Max 12). **Get Many (Ad Entity)** reads `GET /ad-entities` (campaigns, ad sets and ads), with the **Platform** and **Level** filters.
- **Reports**: every report is a `GET /reports/{name}` and returns the response object unchanged, as one item, with the keys in Portuguese. The main parameters have their own fields (period as **Start Date** and **End Date**, **Group By**, **View**, **Lead ID**...) and the optional ones are in **Filters**; **Additional Parameters (JSON)** sends any other parameter of the API reference (the fields win over the JSON). Booleans go as `true`/`false`, lists as repeated keys (names separated by commas, or a JSON array when a name has a comma) and objects as JSON text. The reports are Get Performance (`performance`), Get Performance Detail (`performance-detail`), Get Audiences (`audiences`), Get Content (`content`), Get Ad Status (`ad-status`), Get Ad Items (`ad-items`), Get Traffic Standards (`traffic-standards`), Get Traffic Tasks (`traffic-tasks`), Get Leads Report (`leads`), Get Sales Report (`sales`), Get Sales List (`sales-list`), Get Lead Journey (`lead-journey`), Get Email Report (`email`), Get WhatsApp Groups Report (`whatsapp-groups`), Get Site Report (`site`) and Get Account Summary (`account-summary`). Any key works, including read-only.
- **Lead history**: **Get Activities** (`GET /leads/{id}/activities`) and **Get Notes** (`GET /leads/{id}/notes`) have Return All and Limit. **Create Note** (`POST /leads/{id}/notes`) takes the **Note** text (1 to 5000 characters) and the **Type** (note, call, WhatsApp, meeting or email). It needs a read and write key.
- **Get Submissions (Form)** reads `GET /forms/{id}/submissions` with Return All and Limit, and the **Status** (complete or incomplete) and **Since** filters.
- **Email campaigns**: Create Draft only creates a draft. **Send** (`POST /email-campaigns/{id}/send`) sends the draft to its audience: empty **Send At** sends now, and a date schedules it (a date without a time zone is read in the workflow time zone; sending later needs the scheduling feature of the plan). It cannot be undone, and a campaign that already left the draft state returns a conflict error. **Send Test** sends the campaign to one address (5 tests per hour in the account). **Pause**, **Resume** and **Cancel** control a campaign that was sent. Update Draft ignores empty values, and a campaign that is no longer a draft returns a conflict error. These operations need a read and write key.

### Datta CRM Trigger node

The trigger registers a webhook in your CRM account when the workflow is activated (or when you listen for a test event) and removes it when the workflow is deactivated.

- **Events**: pick one or more events. The list comes from your account.
- **Filters** (optional): list, stage, from stage, to stage, tag, form, product, origin and channel. A filter only applies to the events that support it; for example Product only affects sale events.
- **Ignore Changes Made by This API Key** (on by default): skips events caused by the credential used by the trigger. Keep it on if the workflow writes back to Datta CRM with the same credential, to avoid loops.
- **HTTPS on port 443**: Datta CRM only delivers to `https://` URLs on port 443. It also refuses private and loopback addresses. A local n8n needs a public HTTPS URL, for example through a tunnel.
- **Signature**: every delivery is signed with `x-crm-signature` (HMAC-SHA256 of the raw body). The node verifies it automatically and answers `401` to deliveries with an invalid signature, which do not start the workflow.
- **Test and production**: n8n has a separate test URL and production URL for the same node. The trigger keeps one webhook for each, so the two listeners are independent. Listening for a test event again first removes the CRM webhook left by the previous listen for that same test URL.
- **Limits**: an account can have up to 50 webhooks. Webhooks created by a key stop working when that key is revoked or expires; update the credential with a new key and reactivate the workflow.

The workflow receives the delivery body: event id, event name, timestamps, organization, actor, `data` and, when available, `previous`.

### Errors and rate limits

When the API returns an error, the node shows the CRM message (which explains how to fix it) and the error code. Validation errors list the fields that failed. Enable **Continue On Fail** on the node to handle errors in the workflow: the failed item has `error` (the message) and, when available, `description` (code, request ID and validation details).

The API allows 120 calls per minute per key. Above that it answers `429` (`rate_limited`) with a `Retry-After` header. Enable **Retry On Fail** in the node settings to retry automatically, and use Get Many instead of looping over single requests where you can.

## Development

```sh
npm install
npm run dev     # starts n8n with the nodes loaded and rebuilds on change
npm test        # unit tests (vitest)
npm run lint
npm run build
```

The test suite (vitest) covers the request layer, every resource, load options, webhook signature verification and the trigger lifecycle. CI runs lint, tests and build on every pull request.

## Releasing

Releases are published only by GitHub Actions, never from a local machine.

Pushing a tag named `X.Y.Z` (no `v` prefix, for example `0.1.0`) runs `.github/workflows/publish.yml`. The workflow runs `npm ci --ignore-scripts` and `npm test`, then `npm run release`, which runs lint, build and `npm publish` with npm provenance.

Maintainers can start a release locally with `npm run release`. release-it runs lint and build, asks for the version bump, updates `CHANGELOG.md`, commits, tags and pushes, and creates the GitHub release. It does not publish to npm; pushing the tag is what triggers the workflow above.

## License

[MIT](LICENSE)
