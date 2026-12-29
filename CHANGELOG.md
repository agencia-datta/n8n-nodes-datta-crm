# Changelog

## 0.14.0

The Datta CRM API now only reads, creates and keeps things in draft: sending, publishing, turning on and deleting are done inside Datta CRM, and the API answers `403` `crm_only` to them. **Check your workflows before updating.** The credential does not change (API Key and Base URL).

Removed operations. A workflow that still uses one of them fails with a message that says the action is now done inside Datta CRM, without calling the API:

- **Email Campaign → Send**: keep Create Draft or Update Draft, then open the campaign in Datta CRM and send or schedule it there.
- **Email Campaign → Send Test**: send the test from the campaign in Datta CRM.
- **Email Campaign → Resume** and **Cancel**: resume or cancel in Datta CRM. **Pause** stays in the node.
- **Automation → Delete**: delete it in Datta CRM. To only stop the runs, use **Pause**.

Changed:

- **Automation → Create** and **Update** no longer offer the **Active** status: save as **Draft** or **Paused** and turn it on in Datta CRM. A workflow saved with Active gets `crm_only`.
- **Automation → Update**: the **Definition** of an active automation is changed in Datta CRM (`crm_only`).
- **Email Campaign → Update Draft**: the content of an automatic email that an active automation uses is changed in Datta CRM (`crm_only`). It is also refused while there are automation emails of it in the queue, even with the automation paused.
- **Automation → Activate**, **Form → Activate** and **Form → Deactivate** stay in the node, but the API refuses to turn an automation on and to publish or unpublish a form: do it in Datta CRM and remove the step.
- **Form → Create**: **Is Active** now defaults to off and the form is created as a draft. Publish it in Datta CRM; a workflow saved with **Is Active** on gets `crm_only`. **Form → Update** works on drafts only.
- A `crm_only` error shows the CRM message and, in the description, the address of the screen where the action is done.
- **Datta CRM Trigger**: a new webhook waits for approval in Datta CRM (**Integrations → Webhooks**, **Aprovar envio**) and delivers nothing until then. **After publishing a workflow, approve its webhook.** The trigger keeps a webhook that is waiting (instead of creating it again on every check) and logs "Aprove este webhook no Datta CRM".

## 0.13.0

Sends the Meta cookies and the Google iOS click IDs with the lead, so purchase conversions sent by the CRM match the ad click. Needs the Datta CRM version with these fields in `tracking` of `POST /leads`: older versions reject them with 400. The credential does not change.

- **Lead → Create or Update** has four new fields in **Tracking**: **Facebook Browser ID (Fbp)** (`fbp`, the `_fbp` cookie), **Facebook Click Cookie (Fbc)** (`fbc`, the `_fbc` cookie), **Google GBRAID** (`gbraid`) and **Google WBRAID** (`wbraid`). Empty values are not sent, like the other tracking fields.

## 0.12.0

Reads ad metrics and every CRM report, follows the history of a lead and the submissions of a form, and sends and controls email campaigns, so a flow can answer questions about the account without leaving n8n. Needs the Datta CRM version with these routes in the public API: older versions return 404. The credential does not change (API Key and Base URL); sending and creating notes need a read and write key.

- **Ad Metric → Get Many** (`GET /ad-metrics`): **Start Date** and **End Date** (up to 93 days), **Platform** and **Campaign ID**, with Return All and Limit (500 rows per page). New **Ad Entity** resource with **Get Many** (`GET /ad-entities`): **Platform** and **Level** filters.
- **Report** has one operation for each new report, all `GET /reports/{name}`: Get Performance, Get Performance Detail, Get Audiences, Get Content, Get Ad Status, Get Ad Items, Get Traffic Standards, Get Traffic Tasks, Get Leads Report, Get Sales Report, Get Sales List, Get Lead Journey, Get Email Report, Get WhatsApp Groups Report, Get Site Report and Get Account Summary. The main parameters are fields (period, **Group By**, **View**, **Lead ID**...), the optional ones are in **Filters**, and **Additional Parameters (JSON)** sends any other parameter of the API. Each returns the response object unchanged, as one item.
- **Lead**: **Get Activities** (`GET /leads/{id}/activities`), **Get Notes** (`GET /leads/{id}/notes`) and **Create Note** (`POST /leads/{id}/notes`, **Note** and **Type**: note, call, WhatsApp, meeting or email).
- **Form → Get Submissions** (`GET /forms/{id}/submissions`): filters **Status** (complete or incomplete) and **Since**.
- **Email Campaign**: **Send** (`POST /email-campaigns/{id}/send`, now or at **Send At**), **Send Test** (`POST .../test`), **Pause**, **Resume** and **Cancel**. The texts that said the node never sends email were updated: Create Draft still only creates a draft.
- The page size of the paginated lists can now be up to 500, as `/ad-metrics` and `/ad-entities` accept (the other lists keep 200, and email campaigns 50).

## 0.11.0

Builds and manages automations from n8n. Needs the Datta CRM version with `/api/v1/automations` (already in production). The credential does not change (API Key and Base URL); creating, changing and deleting need a read and write key.

- New **Automation** resource: **Create** (`POST /automations`: **Name**, **Definition** as a v2 graph and **Status**, default Draft), **Update** (`PATCH /automations/{id}`: name, status and/or definition; a new definition replaces the whole flow), **Activate** and **Pause** (only the status), **Delete** (also deletes the run history), **Get** and **Get Many** (filters **Status** and **Trigger Event**, with cursor pagination).
- **Get Builder Options** (`GET /automations/trigger-options`) and **Get WhatsApp Senders** (`GET /automations/whatsapp-senders`) return what a flow can use: events, filter paths, action types and their `config`, stages, lists, tags, WhatsApp numbers and templates.
- The automation is picked from a dropdown ("name (status)") or given by ID with an expression.

## 0.10.0

Sends the buyer's CPF or CNPJ with the sale. Needs the Datta CRM version with `buyer.document` in `POST /sales` and `PATCH /sales/{id}`: older versions ignore the field. The credential does not change (API Key and Base URL).

- **Sale → Create or Update** and **Sale → Update** have a new **Document** in **Buyer** (`buyer.document`): the buyer's CPF or CNPJ, with or without punctuation. It is saved on the sale (digits only) and fills the lead's CPF or CNPJ field when that field is empty. A sale with only the document, without email and phone, is linked to the lead that already has that CPF or CNPJ; if none has it, the sale stays without a lead.
- The sale in the output has two new fields from the API: `buyer.document` and `excludedFromSalesCount` (true when the sale has a sale tag marked "does not count as a sale", like the automatic "Parcela ou renovação" tag every account has for charge number 2 or more: the sale adds to revenue but not to the number of sales in the reports). Keep sending **Charge Number** on installments and renewals: that tag reads it.

## 0.9.0

Reads the period summary of the weekly reports and tells sales from installments, so the last n8n flows can leave the internal routes. Needs the Datta CRM version with `GET /api/v1/reports/weekly-summary`: older versions return 404. The credential does not change (API Key and Base URL).

- New **Report** resource with **Get Weekly Summary** (`GET /reports/weekly-summary`): **Start Date** (`de`) and **End Date** (`ate`) as YYYY-MM-DD, and in **Options** **Timezone** (`timezone`, default America/Sao_Paulo) and **Funnels** (`funis`, names separated by commas). Returns `{ organizationId, range, currency, total, funnels }` unchanged: spend, sign-ups, sales, revenue, MQL/SQL and levels for the account and each funnel.
- **Sale → Create or Update** and **Sale → Update** have a new **Charge Number** in **Financial Details** (`mirror.chargeNumber`, 1 to 1000): 1 is the sale; 2 or more is an installment or a renewal.

## 0.8.0

Finds new sign-ups and filters sales by tag, so a flow can work on recent leads and buyers without relying on when the record was last saved. Needs the Datta CRM version with `capturedSince` in `GET /leads` (`origin`, `includeHidden`, sale tags and `adId` already exist in the API). The credential does not change (API Key and Base URL).

- **Lead → Get Many** has new filters: **Captured Since** (`capturedSince`: leads that signed up at or after the date; every sign-up counts, and a lead without a sign-up record counts by its sign-up date), **Origin** (site, WhatsApp or Instagram) and **Include Hidden**. **Updated Since** now says that any edit counts, so it is not the sign-up date.
- **Sale → Get Many** has a new **Tags** filter (sales with any of the given sale tags). **Occurred Since** now says it uses the sale date (`occurredAt`) and leaves out sales without one.
- **Sale → Create or Update** has new **Tags** (only adds) and **Ad ID**; **Sale → Update** has new **Add Tags**, **Remove Tags** and **Ad ID**.
- Query lists are sent as repeated keys (`?tag=a&tag=b`).

## 0.7.1

Datta CRM moved to `https://dattacrm.com.br` (the old address keeps working). New credentials now default to the new Base URL, and the README and help links point to `ajuda.dattacrm.com.br`. Credentials already saved keep the Base URL they have; nothing changes in the nodes.

## 0.7.0

Sends daily ad metrics to Datta CRM, so a flow in n8n can feed the media panels. Needs the Datta CRM version with `POST /api/v1/ad-metrics`: older versions return 404. The credential does not change (API Key and Base URL); the key needs read and write access.

- New **Ad Metric** resource with **Send** (`POST /ad-metrics`): **Platform** (Meta, Google, TikTok or LinkedIn) and **Records**. With **Use Input Items**, every input item is a record already in camelCase (`date` and `adId` are required; optional: `accountId`, `accountName`, `campaignId`, `campaignName`, `adsetId`, `adsetName`, `adName`, `adStatus`, `adUrl`, `adThumbnail`, `spend`, `impressions`, `reach`, `clicks`, `pageViews`, `platformLeads`, `checkouts`, `platformPurchases`, `platformRevenue`, `messagingStarted`, `currency` and `extra`). With **JSON**, the list of records is written in the node (or comes from an expression).
- The records are split into batches of up to 500 (**Batch Size**, default and maximum 500) and the node returns one item per batch with `{ "upserted": n }`. A record of the same day and ad is updated, so a resend does not duplicate. When a batch fails, the error shows which batch it was.

## 0.6.0

Creates custom fields from n8n, so a new form field does not need a trip to the CRM first. Needs the Datta CRM version with `POST /custom-fields` (`create_custom_field`): older versions return 404. The credential does not change (API Key and Base URL).

- New **Custom Field** resource: **Create** (`POST /custom-fields`: Name, Type, Options for select types and an optional Key derived from the name) and **Get Many** (`GET /custom-fields`). Create is idempotent by key: an existing field with the same key and type is returned unchanged (`result: matched`); another type returns `conflict`.
- **Lead → Create or Update** has a new **Create Missing Custom Fields** option in Additional Fields, off by default: before sending the lead, it creates as text the keys of Custom Fields that do not exist in the account yet, once per execution.

## 0.5.0

Follows the click tracking of `POST /leads` in Datta CRM. Needs the Datta CRM version with `utm.id` and `tracking` in `POST /leads`: older versions accept the request but drop these fields. The credential does not change (API Key and Base URL).

- **Lead → Create or Update** has a new **Tracking** collection in Additional Fields: **Facebook Click ID** (`fbclid`), **Google Click ID** (`gclid`), **TikTok Click ID** (`ttclid`), **Click to WhatsApp Click ID** (`ctwa_clid`), **Ad Source ID** (`source_id`), **Page URL** and **Referrer**. They go to the lead and to the capture in its journey. Only filled fields are sent, trimmed.
- The **UTM** collection has a new **ID** field (`utm_id`).

## 0.4.0

Follows the lead capture of Datta CRM: every accepted delivery of **Lead → Create or Update** records a capture in the lead's journey. Needs the Datta CRM version with `occurredAt` and `eventId` in `POST /leads`. The credential does not change (API Key and Base URL).

- **Lead → Create or Update** has two new optional fields in Additional Fields: **Captured At** (`occurredAt`: when the lead was captured in the source tool; without it the time of arrival is used, and more than 5 minutes in the future returns 400) and **Event ID** (`eventId`: ID of the delivery in the source tool, 1 to 200 characters, so a resend does not record another capture). A Captured At without a time zone is read in the workflow time zone and sent as ISO 8601.
- The lists (**List Names or IDs**) and tags always come from the node: the description no longer mentions a list set in the API key.

## 0.3.0

Follows the funnel per list of Datta CRM: the stage, the value and the loss reason of a lead belong to each list, and there are no more pipelines or stage probabilities. Needs the Datta CRM version with the funnel per list.

- New **Lead → Update in List** (`PATCH /leads/{id}/lists/{listId}`): stage, value and loss reason of the lead in one list.
- New **List → Get Stages**: the funnel stages of one list. List (Get Many) also returns `hasFunnel` and `stages`.
- New **Loss Reason → Get Many** resource (`GET /loss-reasons`).
- Stage dropdowns come from the lists ("folder / list / stage"); in Update in List they show only the stages of the chosen list.
- **Datta CRM Trigger**: the **Pipeline** filter is replaced by **List**. Stage filters list the stages of every list with a funnel.

Breaking changes:

- **Lead → Move to Stage** is removed: use **Update in List**. A workflow saved with it fails with a message pointing to the new operation.
- **Lead → Create or Update** no longer has Pipeline, Stage and Value, and **Lead → Update** no longer has Value and Loss Reason. Values saved in these fields by 0.2.x workflows are not sent anymore (the CRM would answer `field_moved`); add an Update in List step to set them.
- **Lead → Get Many** no longer has the Pipeline filter. The Stage filter returns leads with that stage in any list.
- **Form → Create** no longer has Funnel Stage: the CRM ignores it, since forms do not put leads in a funnel.
- Trigger filters by pipeline saved by 0.2.x workflows are not sent.
- The lead output has no `pipelineId`, `stageId` or `value`: they are inside each item of `lists`.

## 0.2.0

Follows the new organisation of leads in Datta CRM: origin → folder → list, with no default list.

- **List → Create** has **Folder** and **Origin**. Without a folder, the CRM uses the only folder of the origin (Site by default) and returns `folder_required` when the origin has no folder or several. Workflows saved with 0.1.x keep sending only the name, with the Site origin.
- New **Folder → Get Many** resource (`GET /folders`).
- **Lead → Create or Update**: **List Names or IDs** moved out of Additional Fields and is shown next to email and phone, with the rule that a new lead needs a list unless the API key has one (`list_required`). Lists saved in Additional Fields by 0.1.x workflows are still sent. **Source** is marked as ignored by the CRM.
- List dropdowns show "folder / list". Folder dropdowns show "origin / folder".

## 0.1.1

- Published through npm trusted publishing (OIDC) from GitHub Actions, with provenance.
- The package no longer ships the TypeScript build cache (`dist/tsconfig.tsbuildinfo`).
- No changes to the nodes or the credential.

## 0.1.0

First release.

- **Datta CRM API** credential (API key and base URL) with a connection test.
- **Datta CRM** node with these resources:
  - Lead: Create or Update, Get, Get Many, Update, Move to Stage, Add Tags, Remove Tags, Add to Lists, Remove From Lists.
  - List: Create, Get Many.
  - Sale: Create or Update, Get, Get Many, Update.
  - Form: Create, Get, Get Many, Update, Activate, Deactivate.
  - Email Campaign: Create Draft, Get, Get Many, Update Draft.
- **Datta CRM Trigger** node: signed webhooks with event selection, filters and "Ignore Changes Made by This API Key".
