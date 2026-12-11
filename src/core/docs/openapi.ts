/**
 * OpenAPI 3 description of the REST API, served by Swagger UI at /api/docs and as JSON at
 * /api/docs/openapi.json (?download=1 for a file). Keep in sync with the *.controller.ts files.
 */
import { integrationPaths, integrationSchemas, integrationTag } from './openapi.integrations.js';
import { workflowPaths, workflowSchemas, workflowTags } from './openapi.workflow.js';

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema: object, description = 'OK') => ({ description, content: { 'application/json': { schema } } });
const body = (schema: object, required = true) => ({ required, content: { 'application/json': { schema } } });
const errors = (...codes: number[]) =>
  Object.fromEntries(codes.map((c) => [String(c), { $ref: `#/components/responses/Error${c}` }]));
const paged = (item: string, key = 'data') => ({
  allOf: [ref('PageMeta'), { type: 'object', required: [key], properties: { [key]: { type: 'array', items: ref(item) } } }],
});

const nullableString = { type: 'string', nullable: true };
const money = { type: 'string', pattern: '^\\d+\\.\\d{2}$', example: '15000.00' };
const status = {
  type: 'string', maxLength: 60, example: 'Pending',
  description: 'A status code from Settings > Configuration > Statuses (GET /lookups); matched case-insensitively',
};
const entity = {
  name: 'entity', in: 'path', required: true,
  schema: { type: 'string', enum: ['countries', 'states', 'cities', 'business-units', 'teams', 'statuses', 'processes', 'erp-systems'] },
};
const itemId = { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } };

export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'Cargill Custom Apps API',
    version: '1.0.0',
    description: [
      'REST API for the Cargill payment-processing apps (GP, SJO, ROSPBU).',
      '',
      '**Auth**: call `POST /auth/login` (or `POST /auth/sso` with a Microsoft Entra ID token), then click **Authorize** and paste the returned `token`.',
      'Sessions end on `POST /auth/logout` or after SESSION_IDLE_TIMEOUT_MINUTES (default 30) without API calls.',
      'Demo users (password `password`): `admin@cargill.com` (Admin), `GP.user@cargill.com`, `sjo.user@cargill.com`, `rospbu.user@cargill.com`.',
      '',
      '**Errors** are `{ "message": "..." }`; validation errors also carry `details`.',
      'Database function errors map CA400 → 400, CA404 → 404, CA409 → 409.',
      '',
      '[Download this OpenAPI JSON](/api/docs/openapi.json?download=1)',
    ].join('\n'),
  },
  servers: [{ url: '/api', description: 'This server' }],
  tags: [
    { name: 'System' },
    { name: 'Auth', description: 'Login screen' },
    { name: 'Apps', description: 'Dashboard / menu' },
    { name: 'Invoices', description: 'Invoices grid, Create Invoice, Bulk Upload, Invoice Detail' },
    { name: 'Invoice views', description: 'App > Invoices "View" filter: saved column + filter sets of the invoice list (built-in "All Invoices", the user\'s own, public ones), and the list itself' },
    { name: 'Reports', description: 'App > Reports tab: saved reports (public ones and the user\'s own), report builder (fields, preview), results, export, subscriptions' },
    { name: 'Files', description: 'Signed attachment downloads (no bearer token)' },
    { name: 'App Config', description: 'Admin Configuration screen (admin only)' },
    { name: 'Users', description: 'Settings / User Access Management (admin only)' },
    { name: 'Lookups', description: 'Dropdown sources' },
    { name: 'Configuration', description: 'Settings > Configuration master data: countries, states, cities, BUs, teams, statuses, processes' },
    { name: 'Mailboxes', description: 'Settings > Email Configuration > Email Registration: registered mailboxes the email poller reads (admin only)' },
    { name: 'Inbox', description: 'Application Inbox: emails received by the mailboxes of the application (every user with access to the application)' },
    integrationTag,
    ...workflowTags,
  ],
  security: [{ bearerAuth: [] }],
  paths: {
    '/health': {
      get: {
        tags: ['System'], summary: 'Service, database and attachment storage health', security: [],
        responses: {
          200: json(ref('Health')),
          503: json(ref('Health'), 'Database unreachable'),
        },
      },
    },
    '/docs/openapi.json': {
      get: {
        tags: ['System'], summary: 'This OpenAPI document', security: [],
        parameters: [{ name: 'download', in: 'query', schema: { type: 'string', enum: ['1'] }, description: 'Send as a file attachment' }],
        responses: { 200: json({ type: 'object' }) },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'], summary: 'Sign in with email or short username', security: [],
        requestBody: body(ref('LoginRequest')),
        responses: {
          200: json(ref('LoginResponse')),
          ...errors(400, 401),
          403: { $ref: '#/components/responses/Error403' },
        },
      },
    },
    '/auth/options': {
      get: {
        tags: ['Auth'], summary: 'Sign-in methods shown on the login page and the inactivity timeout', security: [],
        responses: { 200: json(ref('AuthOptions')) },
      },
    },
    '/auth/sso': {
      post: {
        tags: ['Auth'], summary: 'Sign in with Microsoft Entra ID (Azure AD)', security: [],
        description: 'Send the Entra ID access token MSAL acquired for this API (scope `api://<API client id>/access_as_user`). '
          + 'The server checks signature (tenant JWKS), issuer, tenant, audience, expiry and scope, then maps the account by '
          + 'email to an Active user with authProvider `AD`. Roles and app access come from Settings > Users. '
          + 'Returns the same profile + app token as `/auth/login`.',
        requestBody: body(ref('SsoRequest')),
        responses: {
          200: json(ref('LoginResponse')),
          ...errors(400, 401),
          403: json(ref('Error'), 'Account not registered as an AD user, or suspended'),
          501: json(ref('Error'), 'Microsoft sign-in not configured (AZURE_AD_ENABLED=false)'),
          503: json(ref('Error'), 'Entra ID signing keys could not be loaded'),
        },
      },
    },
    '/auth/logout': {
      post: {
        tags: ['Auth'], summary: 'Sign out: ends the server-side session, the token is rejected from now on',
        responses: { 200: json({ type: 'object', properties: { message: { type: 'string' } } }), ...errors(401) },
      },
    },
    '/auth/me': {
      get: {
        tags: ['Auth'], summary: 'Current user (also counts as activity for the inactivity timeout)',
        responses: { 200: json(ref('CurrentUser')), ...errors(401) },
      },
    },
    '/auth/me/preferences': {
      get: {
        tags: ['Auth'], summary: 'The signed-in user\'s UI preferences (language, last invoice list view per app module)',
        responses: { 200: json(ref('UserPreferences')), ...errors(401, 404) },
      },
      put: {
        tags: ['Auth'], summary: 'Change some UI preferences: only the keys sent change',
        description: 'defaultViews merges per app module slug (the {appId} of the URLs); a null view id forgets that module\'s view (the list opens "All Invoices"). '
          + 'Unknown keys, other languages, unknown app modules and view ids that are not uuids -> 400.',
        requestBody: body({
          type: 'object', additionalProperties: false,
          properties: {
            language: { type: 'string', enum: ['en', 'es'] },
            defaultViews: { type: 'object', additionalProperties: { type: 'string', format: 'uuid', nullable: true }, example: { GP: '0b8c1d2e-3f40-4a5b-9c6d-7e8f90123456', sjo: null } },
          },
        }),
        responses: { 200: json({ type: 'object', properties: { message: { type: 'string' }, data: ref('UserPreferences') } }), ...errors(400, 401, 404) },
      },
    },
    '/apps': {
      get: {
        tags: ['Apps'], summary: 'Applications the caller may open (all for admins)',
        responses: { 200: json({ type: 'array', items: ref('Application') }), ...errors(401) },
      },
    },
    '/app-modules': {
      get: {
        tags: ['Apps'], summary: 'Active app modules for "Target application" dropdowns (admin only)',
        description: 'Admin only (Settings screens); other users get 403. Active modules of active applications, ordered by application, '
          + 'then module name. Use `slug` as the `moduleSlug` of a mailbox.',
        responses: { 200: json({ type: 'array', items: ref('AppModuleOption') }), ...errors(401, 403) },
      },
    },
    '/apps/{appId}/invoices': {
      parameters: [{ $ref: '#/components/parameters/AppId' }],
      get: {
        tags: ['Invoices'], summary: 'Invoices of one app (newest reception date first)',
        parameters: [
          { $ref: '#/components/parameters/Search' },
          { name: 'status', in: 'query', schema: { type: 'string', default: 'ALL', enum: ['ALL', 'Pending', 'Approved', 'Processed', 'Rejected'] } },
          { $ref: '#/components/parameters/Page' },
          { $ref: '#/components/parameters/Limit' },
        ],
        responses: { 200: json(paged('InvoiceListItem')), ...errors(400, 401, 403, 404) },
      },
      post: {
        tags: ['Invoices'], summary: 'Create one invoice',
        description: 'Creates the vendor (by CUIT) and country station when they do not exist yet. Counts toward the app\'s daily invoice limit. '
          + 'SJO app: Country, BU, ERP and ID Fiscal are required and vendor / CUIT / amount are optional (see InvoiceInput).',
        requestBody: body(ref('InvoiceInput')),
        responses: { 201: json(ref('CreateInvoiceResponse'), 'Created'), ...errors(400, 401, 403, 404, 409) },
      },
    },
    '/apps/{appId}/invoices/bulk': {
      parameters: [{ $ref: '#/components/parameters/AppId' }],
      post: {
        tags: ['Invoices'], summary: 'Create up to 500 invoices (all or nothing)',
        requestBody: body(ref('BulkInvoiceRequest')),
        responses: { 201: json(ref('BulkInvoiceResponse'), 'Created'), ...errors(400, 401, 403, 404, 409) },
      },
    },
    '/apps/{appId}/invoices/{invoiceId}': {
      parameters: [{ $ref: '#/components/parameters/AppId' }, { $ref: '#/components/parameters/InvoiceId' }],
      get: {
        tags: ['Invoices'], summary: 'Invoice Detail (header, attachments, line items, app fields)',
        description: 'Every app has its own invoice table; invoice ids are unique per app, so the app is part of the path. GPP adds ccpps / sfFields, SJO sjoFields.',
        responses: { 200: json(ref('InvoiceDetail')), ...errors(401, 403, 404) },
      },
    },
    '/apps/{appId}/invoices/{invoiceId}/attachments': {
      parameters: [{ $ref: '#/components/parameters/AppId' }, { $ref: '#/components/parameters/InvoiceId' }],
      get: {
        tags: ['Invoices'], summary: 'Attachments of an invoice (primary first)',
        responses: { 200: json({ type: 'array', items: ref('Attachment') }), ...errors(401, 403, 404) },
      },
      post: {
        tags: ['Invoices'], summary: 'Upload a PDF to the invoice (Invoice Details upload icon)',
        description: 'The raw PDF is the request body (max 20 MB). With primary=true (default) it becomes the PDF shown in the viewer.',
        parameters: [
          { name: 'fileName', in: 'query', required: true, schema: { type: 'string', example: 'IN-0001065698.pdf' } },
          { name: 'title', in: 'query', schema: { type: 'string' } },
          { name: 'primary', in: 'query', schema: { type: 'boolean', default: true } },
        ],
        requestBody: { required: true, content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } } },
        responses: {
          201: json({ type: 'object', properties: { message: { type: 'string' }, data: ref('Attachment') } }, 'Uploaded'),
          ...errors(400, 401, 403, 404),
        },
      },
    },
    '/apps/{appId}/invoices/{invoiceId}/pdf-attachment': {
      parameters: [{ $ref: '#/components/parameters/AppId' }, { $ref: '#/components/parameters/InvoiceId' }],
      get: {
        tags: ['Invoices'], summary: 'Primary PDF metadata with a signed URL',
        responses: { 200: json(ref('PdfAttachmentInfo')), ...errors(401, 403, 404) },
      },
    },
    '/apps/{appId}/invoices/{invoiceId}/audit-history': {
      parameters: [{ $ref: '#/components/parameters/AppId' }, { $ref: '#/components/parameters/InvoiceId' }],
      get: {
        tags: ['Invoices'], summary: 'Invoice Details "Audit History" tab - created / updated / deleted events, newest first',
        description: 'Recorded by a database trigger for every change of the invoice row, by the API (user = the signed-in user) '
          + 'or by background jobs (user = null: SAP / OnBase sync, mailbox). Updates list the changed fields; reference fields '
          + '(process, team, assigned user, cities ...) hold the names at the time of the change.',
        responses: { 200: json({ type: 'object', properties: { data: { type: 'array', items: ref('InvoiceAuditEvent') } } }), ...errors(401, 403, 404) },
      },
    },
    '/apps/{appId}/invoices/{invoiceId}/status': {
      parameters: [{ $ref: '#/components/parameters/AppId' }, { $ref: '#/components/parameters/InvoiceId' }],
      patch: {
        tags: ['Invoices'], summary: 'DEPRECATED - change the workflow status (use POST .../transitions)', deprecated: true,
        description: 'A shim over the workflow engine: the move is checked like any other (role, team, status, guards), so a status the user may not set is a 400. '
          + 'Without expectedVersion the current version is quoted (no lost-update check). Answers with a Deprecation header.',
        requestBody: body({ type: 'object', required: ['status'], properties: { status, expectedVersion: { type: 'integer', minimum: 1, description: 'rowVersion the page read (409 when stale)' } } }),
        responses: {
          200: json({ type: 'object', properties: { message: { type: 'string' }, data: { type: 'object', properties: { id: { type: 'string' }, status, rowVersion: { type: 'integer' } } } } }),
          ...errors(400, 401, 403, 404, 409),
        },
      },
    },
    '/apps/{appId}/invoices/{invoiceId}/details': {
      parameters: [{ $ref: '#/components/parameters/AppId' }, { $ref: '#/components/parameters/InvoiceId' }],
      put: {
        tags: ['Invoices'], summary: 'Save the Super User fields of the Invoice Details page',
        description: 'Send every field; null clears a dropdown ("--None--"). assignedUserId is no longer accepted here (400): assigning is PUT .../assignees/{roleCode}; the stored assignee is kept.',
        requestBody: body(ref('InvoiceDetailsInput')),
        responses: {
          200: json({ type: 'object', properties: { message: { type: 'string' }, data: ref('InvoiceDetail') } }),
          ...errors(400, 401, 403, 404),
        },
      },
    },
    '/apps/{appId}/invoices/{invoiceId}/send-to-previous-team': {
      parameters: [{ $ref: '#/components/parameters/AppId' }, { $ref: '#/components/parameters/InvoiceId' }],
      post: {
        tags: ['Invoices'], summary: 'DEPRECATED - move the invoice back to the previous team (use POST .../transitions)', deprecated: true,
        description: 'A shim over the workflow engine: runs the signed-in user\'s "previous team" option; 400 when the user has none (or more than one).',
        responses: {
          200: json({ type: 'object', properties: { message: { type: 'string' }, data: { type: 'object', properties: { id: { type: 'string' }, stage: ref('NamedRef'), status: { type: 'string' }, rowVersion: { type: 'integer' } } } } }),
          ...errors(400, 401, 403, 404, 409),
        },
      },
    },
    '/apps/{appId}/invoices/{invoiceId}/ccpp': {
      parameters: [{ $ref: '#/components/parameters/AppId' }, { $ref: '#/components/parameters/InvoiceId' }],
      get: {
        tags: ['Invoices'], summary: 'GPP Invoice Detail "CCPP" tab - list rows (condensed columns)',
        responses: { 200: json({ type: 'array', items: ref('CcppListItem') }), ...errors(401, 403, 404) },
      },
      post: {
        tags: ['Invoices'], summary: 'GPP Invoice Detail "CCPP" tab - add a row',
        requestBody: body(ref('CcppInput')),
        responses: {
          201: json({ type: 'object', properties: { message: { type: 'string' }, data: ref('CcppDetail') } }, 'Created'),
          ...errors(400, 401, 403, 404),
        },
      },
    },
    '/apps/{appId}/invoices/{invoiceId}/ccpp/{ccppId}': {
      parameters: [
        { $ref: '#/components/parameters/AppId' },
        { $ref: '#/components/parameters/InvoiceId' },
        { name: 'ccppId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      get: {
        tags: ['Invoices'], summary: 'GPP Invoice Detail "CCPP" tab - row-expand detail (all fields)',
        responses: { 200: json(ref('CcppDetail')), ...errors(401, 403, 404) },
      },
      put: {
        tags: ['Invoices'], summary: 'GPP Invoice Detail "CCPP" tab - edit a row',
        requestBody: body(ref('CcppInput')),
        responses: {
          200: json({ type: 'object', properties: { message: { type: 'string' }, data: ref('CcppDetail') } }),
          ...errors(400, 401, 403, 404),
        },
      },
    },
    '/apps/{appId}/users': {
      parameters: [{ $ref: '#/components/parameters/AppId' }],
      get: {
        tags: ['Apps'], summary: 'Users an invoice of this app can be assigned to (granted users + admins)',
        responses: {
          200: json({ type: 'array', items: { type: 'object', properties: { id: { type: 'string', format: 'uuid' }, name: { type: 'string' }, email: { type: 'string' } } } }),
          ...errors(401, 403, 404),
        },
      },
    },
    '/apps/{appId}/reports': {
      parameters: [{ $ref: '#/components/parameters/AppId' }],
      get: {
        tags: ['Reports'], summary: 'Reports list - the app\'s public reports and the user\'s own',
        description: 'Newest first; type=recently-viewed is ordered by the user\'s last view. The two "recently" types cover the last 30 days. '
          + 'List rows have definition = null.',
        parameters: [
          { $ref: '#/components/parameters/Search' },
          { name: 'ownership', in: 'query', schema: { type: 'string', enum: ['all', 'mine', 'public'], default: 'all' }, description: 'mine = created by the user; public = public reports (incl. the user\'s public ones)' },
          { name: 'type', in: 'query', schema: { type: 'string', enum: ['all', 'recently-viewed', 'recently-created', 'subscribed'], default: 'all' } },
          { $ref: '#/components/parameters/Page' },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 10 } },
        ],
        responses: { 200: json(paged('Report')), ...errors(400, 401, 403, 404) },
      },
      post: {
        tags: ['Reports'], summary: 'Report builder "Save" of a new report, and "Save As" - created by the signed-in user',
        description: 'The definition is checked against the app\'s field catalog (GET .../reports/fields) -> 400 with a message. '
          + 'Names are unique per app (case-insensitive) -> 409.',
        requestBody: body({
          type: 'object', required: ['name', 'reportType', 'definition'],
          properties: {
            name: { type: 'string', maxLength: 200 },
            description: { type: 'string', maxLength: 1000 },
            isPublic: { type: 'boolean', default: false },
            reportType: ref('ReportKind'),
            definition: ref('ReportDefinition'),
          },
        }),
        responses: { 201: json({ type: 'object', properties: { message: { type: 'string' }, data: ref('Report') } }, 'Created'), ...errors(400, 401, 403, 404, 409) },
      },
    },
    '/apps/{appId}/invoice-views': {
      parameters: [{ $ref: '#/components/parameters/AppId' }],
      get: {
        tags: ['Invoice views'], summary: 'Options of the invoice list "View" filter',
        description: 'The built-in "All Invoices" first (id null, the app\'s usual columns, no filters), then the caller\'s own views, then the app\'s public views of other users (by name).',
        responses: { 200: json({ type: 'object', properties: { data: { type: 'array', items: ref('InvoiceView') } } }), ...errors(401, 403, 404) },
      },
      post: {
        tags: ['Invoice views'], summary: 'New View',
        description: 'Fields come from GET /apps/{appId}/reports/fields?type=invoices. invoice_code is put first among the columns. '
          + 'Blank / long name or invalid definition -> 400; the caller already has a view with that name in the app -> 409.',
        requestBody: body(ref('InvoiceViewInput')),
        responses: { 201: json({ type: 'object', properties: { message: { type: 'string' }, data: ref('InvoiceView') } }, 'Created'), ...errors(400, 401, 403, 404, 409) },
      },
    },
    '/apps/{appId}/invoice-views/run': {
      parameters: [{ $ref: '#/components/parameters/AppId' }],
      post: {
        tags: ['Invoice views'], summary: 'One page of the invoice list through a view',
        description: 'viewId null = "All Invoices". search: the invoice id or a shown text column contains the text (case-insensitive). '
          + 'sortBy / sortDir: a clicked column header (any field key), else the view\'s sort. A private view of another user -> 404. '
          + 'columns always start with invoice_code (the row link).',
        requestBody: body({
          type: 'object',
          properties: {
            viewId: { type: 'string', format: 'uuid', nullable: true, default: null },
            search: { type: 'string', maxLength: 200, default: '' },
            sortBy: { type: 'string', nullable: true, default: null },
            sortDir: { type: 'string', enum: ['asc', 'desc'], default: 'asc' },
            page: { type: 'integer', minimum: 1, default: 1 },
            limit: { type: 'integer', minimum: 1, maximum: 200, default: 10 },
          },
        }),
        responses: { 200: json(ref('ReportRun')), ...errors(400, 401, 403, 404) },
      },
    },
    '/apps/{appId}/invoice-views/{viewId}': {
      parameters: [{ $ref: '#/components/parameters/AppId' }, { name: 'viewId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
      put: {
        tags: ['Invoice views'], summary: 'Edit View (creator only)',
        requestBody: body(ref('InvoiceViewInput')),
        responses: { 200: json({ type: 'object', properties: { message: { type: 'string' }, data: ref('InvoiceView') } }), ...errors(400, 401, 403, 404, 409) },
      },
      delete: {
        tags: ['Invoice views'], summary: 'Delete View (creator only); users who had it as their last view fall back to "All Invoices"',
        responses: {
          200: json({ type: 'object', properties: { message: { type: 'string' }, data: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } } } }),
          ...errors(401, 403, 404, 409),
        },
      },
    },
    '/apps/{appId}/reports/fields': {
      parameters: [{ $ref: '#/components/parameters/AppId' }],
      get: {
        tags: ['Reports'], summary: 'Report builder Fields panel - what a report of the type can show, filter, group and sort by',
        description: 'group: history (invoice-history only: Edit Date, Edited By, Field / Event, Old Value, New Value, Action), invoice (every app), '
          + 'app (this app\'s own invoice columns). Labels are English; the UI translates the shared ones.',
        parameters: [{ name: 'type', in: 'query', schema: { type: 'string', enum: ['invoices', 'invoice-history'], default: 'invoices' } }],
        responses: {
          200: json({ type: 'object', properties: { data: { type: 'array', items: ref('ReportField') } } }),
          ...errors(400, 401, 403, 404),
        },
      },
    },
    '/apps/{appId}/reports/preview': {
      parameters: [{ $ref: '#/components/parameters/AppId' }],
      post: {
        tags: ['Reports'], summary: 'Report builder Preview - runs a definition that is not saved',
        requestBody: body({
          type: 'object', required: ['reportType', 'definition'],
          properties: {
            reportType: ref('ReportKind'), definition: ref('ReportDefinition'),
            page: { type: 'integer', minimum: 1, default: 1 }, limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
          },
        }),
        responses: { 200: json(ref('ReportRun')), ...errors(400, 401, 403, 404) },
      },
    },
    '/apps/{appId}/reports/{reportId}': {
      parameters: [{ $ref: '#/components/parameters/AppId' }, { name: 'reportId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
      get: {
        tags: ['Reports'], summary: 'Report details (records the view for "Recently viewed")',
        description: 'With its definition; the results come from POST .../{reportId}/run. 404 for a private report of another user.',
        responses: { 200: json(ref('Report')), ...errors(400, 401, 403, 404) },
      },
      put: {
        tags: ['Reports'], summary: 'Save a report (creator only; the type does not change)',
        description: '409 when the user is not the creator (use Save As = POST) or the name is used by another report of the app.',
        requestBody: body({
          type: 'object', required: ['name', 'definition'],
          properties: {
            name: { type: 'string', maxLength: 200 }, description: { type: 'string', maxLength: 1000 },
            isPublic: { type: 'boolean', default: false }, definition: ref('ReportDefinition'),
          },
        }),
        responses: { 200: json({ type: 'object', properties: { message: { type: 'string' }, data: ref('Report') } }), ...errors(400, 401, 403, 404, 409) },
      },
      delete: {
        tags: ['Reports'], summary: 'Delete a report (creator only; its views and subscriptions go with it)',
        responses: {
          200: json({ type: 'object', properties: { message: { type: 'string' }, data: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } } } }),
          ...errors(400, 401, 403, 404, 409),
        },
      },
    },
    '/apps/{appId}/reports/{reportId}/run': {
      parameters: [{ $ref: '#/components/parameters/AppId' }, { name: 'reportId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
      post: {
        tags: ['Reports'], summary: 'Report results - one page (records the view)',
        description: 'definition: options changed on the details page and not saved (Show, time frame, grouping, sort, filters, columns); '
          + 'each key given replaces the saved one.',
        requestBody: body({
          type: 'object',
          properties: {
            definition: { allOf: [ref('ReportDefinition')], description: 'Partial: only the changed keys' },
            page: { type: 'integer', minimum: 1, default: 1 }, limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
          },
        }),
        responses: { 200: json(ref('ReportRun')), ...errors(400, 401, 403, 404) },
      },
    },
    '/apps/{appId}/reports/{reportId}/export': {
      parameters: [{ $ref: '#/components/parameters/AppId' }, { name: 'reportId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
      post: {
        tags: ['Reports'], summary: 'Export Details - CSV of the whole result (up to 20,000 rows)',
        description: 'UTF-8 with BOM, header = column labels (the group field first when grouped). Header X-Report-Truncated: true when rows were left out.',
        requestBody: body({ type: 'object', properties: { definition: { allOf: [ref('ReportDefinition')], description: 'Partial: unsaved option changes' } } }),
        responses: { 200: { description: 'CSV file', content: { 'text/csv': { schema: { type: 'string' } } } }, ...errors(400, 401, 403, 404) },
      },
    },
    '/apps/{appId}/reports/{reportId}/subscription': {
      parameters: [{ $ref: '#/components/parameters/AppId' }, { name: 'reportId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
      put: {
        tags: ['Reports'], summary: 'Subscribe to / unsubscribe from a report (idempotent)',
        requestBody: body({ type: 'object', required: ['subscribed'], properties: { subscribed: { type: 'boolean' } } }),
        responses: { 200: json({ type: 'object', properties: { message: { type: 'string' }, data: ref('Report') } }), ...errors(400, 401, 403, 404) },
      },
    },
    '/files/attachments/{app}/{id}': {
      get: {
        tags: ['Files'], summary: 'Download / preview an attachment via a signed URL', security: [],
        description: 'Use the `url` values returned by the invoice endpoints; links expire (FILE_URL_TTL_SECONDS). Attachment ids are unique per app.',
        parameters: [
          { name: 'app', in: 'path', required: true, schema: { type: 'string', enum: ['gpp', 'sjo', 'rospbu'] } },
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'expires', in: 'query', required: true, schema: { type: 'integer' }, description: 'Unix time (seconds)' },
          { name: 'sig', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'download', in: 'query', schema: { type: 'string' }, description: 'Any value forces a download' },
        ],
        responses: {
          200: { description: 'The file', content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } } },
          ...errors(400, 403, 404),
        },
      },
    },
    '/apps/{appId}/mailbox-emails': {
      parameters: [{ $ref: '#/components/parameters/AppId' }],
      get: {
        tags: ['Inbox'], summary: 'Received emails of the application (newest first)',
        description: 'Emails of every mailbox whose module belongs to the application of `appId`. '
          + 'An empty `status` / `mailboxId` value is the same as leaving it out (all).',
        parameters: [
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['New', 'Processed', 'Ignored', 'Failed'] }, description: 'Omitted = every status' },
          { name: 'mailboxId', in: 'query', schema: { type: 'string', format: 'uuid' }, description: 'One mailbox (ids from GET /apps/{appId}/mailboxes); omitted = all' },
          { name: 'search', in: 'query', schema: { type: 'string', maxLength: 255 }, description: 'Case-insensitive "contains" match on subject and sender' },
          { $ref: '#/components/parameters/Page' },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 10 } },
        ],
        responses: { 200: json(paged('MailboxEmailListItem')), ...errors(400, 401, 403, 404) },
      },
    },
    '/apps/{appId}/mailbox-emails/{emailId}': {
      parameters: [{ $ref: '#/components/parameters/AppId' }, { $ref: '#/components/parameters/EmailId' }],
      get: {
        tags: ['Inbox'], summary: 'One received email: header, to / cc, plain-text body, PDF attachments with signed URLs',
        description: '404 "Email not found." when the email doesn\'t exist or belongs to another application.',
        responses: { 200: json(ref('MailboxEmailDetail')), ...errors(400, 401, 403, 404) },
      },
    },
    '/apps/{appId}/mailbox-emails/{emailId}/status': {
      parameters: [{ $ref: '#/components/parameters/AppId' }, { $ref: '#/components/parameters/EmailId' }],
      patch: {
        tags: ['Inbox'], summary: 'Ignore an email, or move it back to New',
        description: 'Allowed: New → Ignored, Failed → Ignored, Ignored → New. Any user of the application may do this. '
          + '404 "Email not found."; 409 "This email is linked to an invoice and can\'t be changed." (Processed or linked to an invoice) '
          + 'or "A failed email can only be ignored.". The response `data` is the email as in GET /apps/{appId}/mailbox-emails/{emailId}.',
        requestBody: body(ref('MailboxEmailStatusUpdate')),
        responses: {
          200: json({ type: 'object', properties: { message: { type: 'string', example: 'Email ignored' }, data: ref('MailboxEmailDetail') } }),
          ...errors(400, 401, 403, 404, 409),
        },
      },
    },
    '/apps/{appId}/mailboxes': {
      parameters: [{ $ref: '#/components/parameters/AppId' }],
      get: {
        tags: ['Inbox'], summary: 'Mailboxes of the application (Inbox mailbox filter)',
        description: 'Mailboxes whose module belongs to the application of `appId`. The admin-only registration list is GET /mailboxes.',
        responses: { 200: json({ type: 'array', items: ref('MailboxOption') }), ...errors(401, 403, 404) },
      },
    },
    '/files/mailbox-attachments/{id}': {
      get: {
        tags: ['Files'], summary: 'Preview / download a PDF received by email via a signed URL', security: [],
        description: 'Use the `attachments[].url` values of GET /apps/{appId}/mailbox-emails/{emailId}; links expire (FILE_URL_TTL_SECONDS). '
          + 'A mailbox link only opens mailbox attachments; an invoice attachment link can\'t be used here (and vice versa). Supports HTTP Range.',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'expires', in: 'query', required: true, schema: { type: 'integer' }, description: 'Unix time (seconds)' },
          { name: 'sig', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'download', in: 'query', schema: { type: 'string' }, description: 'Any value forces a download' },
        ],
        responses: {
          200: { description: 'The file', content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } } },
          206: { description: 'Part of the file (Range request)', content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } } },
          ...errors(400, 403, 404),
        },
      },
    },
    '/apps/{appId}/config': {
      parameters: [{ $ref: '#/components/parameters/AppId' }],
      get: {
        tags: ['App Config'], summary: 'Settings, teams and paged team members of one app',
        parameters: [
          { name: 'team', in: 'query', schema: { type: 'string', default: 'ALL' }, example: 'Reception Team' },
          { $ref: '#/components/parameters/Search' },
          { $ref: '#/components/parameters/Page' },
          { $ref: '#/components/parameters/Limit' },
        ],
        responses: { 200: json(ref('AppConfigResponse')), ...errors(400, 401, 403, 404) },
      },
    },
    '/apps/{appId}/config/settings': {
      parameters: [{ $ref: '#/components/parameters/AppId' }],
      put: {
        tags: ['App Config'], summary: 'Save settings ("Save Changes"); omitted fields are kept',
        requestBody: body(ref('AppSettingsUpdate')),
        responses: {
          200: json({ type: 'object', properties: { message: { type: 'string' }, settings: ref('AppSettings') } }),
          ...errors(400, 401, 403, 404),
        },
      },
    },
    '/apps/{appId}/config/members': {
      parameters: [{ $ref: '#/components/parameters/AppId' }],
      post: {
        tags: ['App Config'], summary: 'Add a team member',
        requestBody: body(ref('AddMemberRequest')),
        responses: {
          201: json({ type: 'object', properties: { message: { type: 'string' }, data: ref('TeamMember') } }, 'Created'),
          ...errors(400, 401, 403, 404, 409),
        },
      },
      delete: {
        tags: ['App Config'], summary: 'Remove team members (ids of other apps are ignored)',
        requestBody: body(ref('RemoveMembersRequest')),
        responses: {
          200: json({ type: 'object', properties: { message: { type: 'string' }, count: { type: 'integer' } } }),
          ...errors(400, 401, 403, 404),
        },
      },
    },
    '/users': {
      get: {
        tags: ['Users'], summary: 'Users (newest first)',
        parameters: [
          { $ref: '#/components/parameters/Search' },
          { name: 'appFilter', in: 'query', schema: { type: 'string', default: 'ALL' }, example: 'GP' },
          { name: 'roleFilter', in: 'query', schema: { type: 'string', default: 'ALL', enum: ['ALL', 'Admin', 'User'] } },
          { $ref: '#/components/parameters/Page' },
          { $ref: '#/components/parameters/Limit' },
        ],
        responses: { 200: json(paged('User')), ...errors(400, 401, 403) },
      },
      post: {
        tags: ['Users'], summary: 'Create a user ("Add New User")',
        requestBody: body(ref('CreateUserRequest')),
        responses: { 201: json(ref('UserEnvelope'), 'Created'), ...errors(400, 401, 403, 409) },
      },
    },
    '/users/{id}': {
      parameters: [{ $ref: '#/components/parameters/UserId' }],
      get: { tags: ['Users'], summary: 'One user', responses: { 200: json(ref('User')), ...errors(401, 403, 404) } },
      put: {
        tags: ['Users'], summary: 'Update name / email / role / status / assigned apps',
        description: '`assignedApps`, when sent, replaces the current assignments. You cannot suspend or demote yourself.',
        requestBody: body(ref('UpdateUserRequest')),
        responses: { 200: json(ref('UserEnvelope')), ...errors(400, 401, 403, 404, 409) },
      },
      delete: {
        tags: ['Users'], summary: 'Delete a user',
        description: 'Invoices they created and their team memberships are kept (unlinked). You cannot delete yourself.',
        responses: {
          200: json({ type: 'object', properties: { message: { type: 'string' }, data: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } } } }),
          ...errors(400, 401, 403, 404),
        },
      },
    },
    '/users/{id}/status': {
      parameters: [{ $ref: '#/components/parameters/UserId' }],
      patch: {
        tags: ['Users'], summary: 'Activate / suspend; omitting status flips the current one',
        requestBody: body({ type: 'object', properties: { status: { type: 'string', enum: ['Active', 'Suspended'] } } }, false),
        responses: { 200: json(ref('UserEnvelope')), ...errors(400, 401, 403, 404) },
      },
    },
    '/lookups': {
      get: { tags: ['Lookups'], summary: 'Vendors, stations, statuses and teams', responses: { 200: json(ref('Lookups')), ...errors(401) } },
    },
    '/master-data/entities': {
      get: {
        tags: ['Configuration'], summary: 'Configuration lists and their form rules',
        responses: { 200: json({ type: 'array', items: ref('MasterDataEntity') }), ...errors(401) },
      },
    },
    '/master-data/{entity}': {
      parameters: [entity],
      get: {
        tags: ['Configuration'], summary: 'Items of one list, ordered by sort order then name (admin)',
        parameters: [
          { $ref: '#/components/parameters/Search' },
          { name: 'parentId', in: 'query', schema: { type: 'integer' }, description: 'states: country id, cities: state id' },
          { name: 'includeInactive', in: 'query', schema: { type: 'boolean', default: true } },
          { $ref: '#/components/parameters/Page' },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 10 } },
        ],
        responses: { 200: json(paged('MasterDataItem')), ...errors(400, 401, 403, 404) },
      },
      post: {
        tags: ['Configuration'], summary: 'Create an item (admin)',
        requestBody: body(ref('MasterDataInput')),
        responses: { 201: json(ref('MasterDataEnvelope'), 'Created'), ...errors(400, 401, 403, 404, 409) },
      },
    },
    '/master-data/{entity}/options': {
      parameters: [entity],
      get: {
        tags: ['Configuration'], summary: 'Active items for dropdowns (any signed-in user)',
        parameters: [{ name: 'parentId', in: 'query', schema: { type: 'integer' } }],
        responses: { 200: json({ type: 'array', items: ref('MasterDataOption') }), ...errors(400, 401, 404) },
      },
    },
    '/master-data/{entity}/{id}': {
      parameters: [entity, itemId],
      put: {
        tags: ['Configuration'], summary: 'Update an item (admin)',
        description: 'Renaming a status code also updates the invoices that use it.',
        requestBody: body(ref('MasterDataInput')),
        responses: { 200: json(ref('MasterDataEnvelope')), ...errors(400, 401, 403, 404, 409) },
      },
      delete: {
        tags: ['Configuration'], summary: 'Delete an item (admin)',
        description: 'Returns 409 while the item is still referenced (a country with states, a team with members, a status used by invoices): deactivate it instead.',
        responses: {
          200: json({ type: 'object', properties: { message: { type: 'string' }, count: { type: 'integer' } } }),
          ...errors(401, 403, 404, 409),
        },
      },
    },
    '/mailboxes': {
      get: {
        tags: ['Mailboxes'], summary: 'Registered mailboxes (ordered by address, then folder)',
        parameters: [
          { name: 'search', in: 'query', schema: { type: 'string', maxLength: 255 }, description: 'Case-insensitive "contains" match on address, folder or target module name' },
          { $ref: '#/components/parameters/Page' },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 10 } },
        ],
        responses: { 200: json(paged('Mailbox')), ...errors(400, 401, 403) },
      },
      post: {
        tags: ['Mailboxes'], summary: 'Register a mailbox ("Add" on Email Registration)',
        description: '`address` is lowercased. `moduleSlug` must be an active module (GET /app-modules); otherwise 400 with '
          + '`details.fieldErrors.moduleSlug`. 409 when the address + folder is already registered (case-insensitive).',
        requestBody: body(ref('MailboxInput')),
        responses: { 201: json(ref('MailboxEnvelope'), 'Created'), ...errors(400, 401, 403, 409) },
      },
    },
    '/mailboxes/{id}': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' }, description: 'Mailbox id' }],
      put: {
        tags: ['Mailboxes'], summary: 'Replace a mailbox (edit form and Active toggle)',
        description: 'Full replace: send all four fields (the Active toggle sends the whole row; last write wins). '
          + 'Keeping the current `moduleSlug` is always allowed, even when that module is now inactive; any other unknown or inactive '
          + 'module returns 400 with `details.fieldErrors.moduleSlug`. Changing `address` or `folder` restarts reading from the start: '
          + '`lastPolledAt` and `lastError` become null. 409 on a duplicate address + folder.',
        requestBody: body(ref('MailboxUpdate')),
        responses: { 200: json(ref('MailboxEnvelope')), ...errors(400, 401, 403, 404, 409) },
      },
      delete: {
        tags: ['Mailboxes'], summary: 'Delete a mailbox that never received an email',
        description: 'Once the mailbox has received emails: 409 "This mailbox has received emails and can\'t be deleted. '
          + 'Set it to Inactive instead." (set `isActive` to false with PUT instead).',
        responses: {
          200: json({ type: 'object', properties: { message: { type: 'string' }, data: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } } } } }),
          ...errors(400, 401, 403, 404, 409),
        },
      },
    },
    ...integrationPaths,
    ...workflowPaths,
  },
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'Token from POST /auth/login or /auth/sso' },
    },
    parameters: {
      AppId: {
        name: 'appId', in: 'path', required: true, description: 'App route slug',
        schema: { type: 'string', example: 'GP', enum: ['GP', 'gpp', 'gp-tool', 'freight-processing', 'sjo', 'sjo-invoice-processing', 'sjo-index-processing', 'rospbu', 'rospbu-invoice-report'] },
      },
      InvoiceId: { name: 'invoiceId', in: 'path', required: true, schema: { type: 'string', example: 'INV-GP-1015' } },
      EmailId: { name: 'emailId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' }, description: 'Received email id' },
      UserId: { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      Search: { name: 'search', in: 'query', schema: { type: 'string' }, description: 'Case-insensitive "contains" match' },
      Page: { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 }, description: 'Clamped to the last page' },
      Limit: { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 5 } },
    },
    responses: {
      Error400: json(ref('Error'), 'Invalid request'),
      Error401: json(ref('Error'), 'Missing, invalid or expired token'),
      Error403: json(ref('Error'), 'Not allowed for this user / application'),
      Error404: json(ref('Error'), 'Not found'),
      Error409: json(ref('Error'), 'Conflict (duplicate, daily limit, ...)'),
    },
    schemas: {
      Error: {
        type: 'object', required: ['message'],
        properties: { message: { type: 'string', example: 'Invoice id(s) already exist: INV-GP-1015' }, details: { type: 'object' } },
      },
      Health: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['ok', 'degraded'] },
          database: { type: 'string', enum: ['up', 'down'] },
          storage: {
            type: 'object',
            description: 'Attachment storage (S3 HeadBucket / local folder), checked at most every 30 s',
            properties: { provider: { type: 'string', enum: ['local', 's3'] }, status: { type: 'string', enum: ['up', 'down'] } },
          },
        },
      },
      PageMeta: {
        type: 'object', required: ['totalItems', 'totalPages', 'page', 'limit'],
        properties: {
          totalItems: { type: 'integer' }, totalPages: { type: 'integer' }, page: { type: 'integer' }, limit: { type: 'integer' },
        },
      },
      LoginRequest: {
        type: 'object', required: ['username', 'password'],
        properties: {
          username: { type: 'string', example: 'admin@cargill.com' },
          password: { type: 'string', format: 'password', example: 'password' },
          isAD: { type: 'boolean', default: false, description: 'true is rejected (400): Azure AD accounts use POST /auth/sso' },
        },
      },
      SsoRequest: {
        type: 'object', required: ['accessToken'],
        properties: { accessToken: { type: 'string', description: 'Entra ID access token for this API (from MSAL)' } },
      },
      AuthOptions: {
        type: 'object',
        properties: {
          passwordLoginEnabled: { type: 'boolean' }, ssoEnabled: { type: 'boolean' },
          sessionIdleTimeoutMinutes: { type: 'integer', example: 30 },
        },
      },
      CurrentUser: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' }, username: { type: 'string' }, name: { type: 'string' }, email: { type: 'string' },
          role: { type: 'string', enum: ['admin', 'user'] },
          assignedApps: { type: 'array', items: { type: 'string' }, example: ['GP', 'sjo'] },
          sessionIdleTimeoutMinutes: { type: 'integer', example: 30, description: 'Signed out after this many minutes without activity' },
        },
      },
      LoginResponse: {
        allOf: [ref('CurrentUser'), {
          type: 'object',
          properties: {
            token: { type: 'string', description: 'App token; valid until POST /auth/logout, the idle timeout or JWT_EXPIRES_IN' },
            authProvider: { type: 'string', enum: ['LOCAL', 'AD'] },
          },
        }],
      },
      Application: {
        type: 'object',
        properties: { id: { type: 'string', example: 'GP' }, name: { type: 'string' }, description: nullableString },
      },
      PdfAttachment: {
        type: 'object', nullable: true,
        properties: { fileName: { type: 'string' }, url: { type: 'string' }, title: nullableString, mimetype: { type: 'string' } },
      },
      InvoiceListItem: {
        type: 'object',
        properties: {
          id: { type: 'string', example: 'INV-GP-1015' },
          appId: { type: 'string', example: 'GP' },
          receptionDate: { type: 'string', format: 'date' },
          emailReceptionDate: { type: 'string', format: 'date-time', nullable: true, description: 'UTC (ISO 8601); shown in the user\'s time zone', example: '2026-07-09T12:30:00.000Z' },
          invoice1a: nullableString, invoice2a: nullableString,
          countryStation: { ...nullableString, example: 'ARG - Rosario Port' },
          vendorName: { ...nullableString, description: 'NULL for SJO invoices' }, cuit: { ...nullableString, example: '30-50001234-9' },
          status,
          rowVersion: { type: 'integer', description: 'Optimistic lock: quote it as expectedVersion when moving the invoice' },
          workflowStage: { ...nullableString, description: 'GP Stage (a status-like value); null for SJO / ROSPBU. Not the same as `stage` (the owning team) in the detail' },
          amount: money, currencyCode: { ...nullableString, example: 'USD' },
          pdfFileName: nullableString, pdfUrl: { ...nullableString, description: 'Signed, short-lived URL' },
          pdfAttachment: ref('PdfAttachment'),
          assignedUser: ref('NamedRef'),
          sjoFields: ref('SjoFields'),
        },
      },
      LookupRef: {
        type: 'object',
        properties: { id: { type: 'string', format: 'uuid' }, code: { type: 'string', example: 'NIC' }, name: { type: 'string', example: 'Nicaragua' } },
      },
      SjoFields: {
        type: 'object', nullable: true, description: 'SJO Invoice Processing fields; null for GP / ROSPBU invoices',
        properties: {
          country: ref('LookupRef'), businessUnit: ref('LookupRef'), erpSystem: ref('LookupRef'),
          idFiscal: { type: 'string', example: '135266470' },
          abNumber: { ...nullableString, example: '39102783' },
          abName: { ...nullableString, example: 'CITIBANK NA' },
          flowTurnDown: { type: 'boolean' }, criticalVendor: { type: 'boolean' }, urgentInvoice: { type: 'boolean' },
          updatedAt: { ...nullableString, format: 'date-time' },
        },
      },
      Attachment: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' }, fileName: { type: 'string' }, url: { type: 'string', description: 'Signed, short-lived URL' },
          title: nullableString, type: { type: 'string', example: 'application/pdf' }, size: { ...nullableString, example: '245 KB' },
          category: { type: 'string', example: 'Invoice Document' }, isPrimary: { type: 'boolean' }, uploadedAt: { type: 'string', format: 'date-time', nullable: true, description: 'UTC (ISO 8601)' },
        },
      },
      LineItem: {
        type: 'object', description: 'Spanish keys match the Invoice Overview table',
        properties: {
          codigo: nullableString, descripcion: nullableString, cantidad: { type: 'string' }, uMedida: nullableString,
          precioUnit: money, bonif: money, subtotal: money, alicuotaIVA: { type: 'string', example: '21%' }, subtotalConIVA: money,
        },
      },
      Ccpp: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' }, producto: { type: 'string' }, emitDocLegal: nullableString, status: { type: 'string' },
          valor: nullableString, km: nullableString, toneladas: nullableString, tarifaUnitaria: nullableString,
          kmFc: nullableString, toneladasFc: nullableString,
        },
      },
      CcppListItem: {
        type: 'object',
        description: 'Condensed columns the CCPP tab list table renders. GET /apps/{appId}/invoices/{invoiceId}/ccpp (GPP).',
        properties: {
          id: { type: 'string', format: 'uuid' }, name: { ...nullableString, description: 'SF "GP CCPP Name" auto-number' },
          cuit: nullableString, currency: nullableString, orderTotalAmount: { type: 'number', nullable: true },
          pendingAmount: { type: 'number', nullable: true }, orderNumber: nullableString, status1: nullableString,
        },
      },
      CcppDetail: {
        type: 'object',
        description:
          'Full "GP CCPP" row (legacy Salesforce object, 55-field export - see gpp.invoice_ccpps). ' +
          'GET /apps/{appId}/invoices/{invoiceId}/ccpp/{ccppId} and the POST/PUT response. Link Invoice / Link Invoice CUIT / ' +
          'Linked Invoice Name are not included - the row is already scoped to its one invoice via the URL.',
        properties: {
          id: { type: 'string', format: 'uuid' }, invoiceId: { type: 'string', format: 'uuid' },
          product: { type: 'string' }, legalDocIssuer: nullableString, status: { type: 'string' },
          value: { type: 'number', nullable: true }, km: { type: 'number', nullable: true }, tons: { type: 'number', nullable: true },
          unitRate: { type: 'number', nullable: true }, kmFc: { type: 'number', nullable: true }, tonsFc: { type: 'number', nullable: true },
          thirdJurisdiction: nullableString, ab: nullableString, aux: nullableString, bp: nullableString,
          closedQuantity: { type: 'number', nullable: true }, pendingQuantity: { type: 'number', nullable: true },
          totalQuantity: { type: 'number', nullable: true }, cc: nullableString, cia: nullableString,
          withholdingCode: nullableString, withholdingConcept: nullableString, matching: nullableString,
          createdBy: { ...ref('NamedRef'), nullable: true } as object,
          account: nullableString, cuit: nullableString, lineDescription: nullableString, receiptDetail: nullableString,
          status1: nullableString, status2: nullableString, receiptDate: nullableString, gcia: nullableString,
          name: { ...nullableString, description: 'SF "GP CCPP Name" auto-number' },
          iibbDestination: nullableString, iibbOrigin: nullableString,
          closedAmount: { ...nullableString, description: 'SF type is Text despite the name' },
          lineAmount: { type: 'number', nullable: true },
          matchedAmount: { ...nullableString, description: 'SF type is Text despite the name' },
          pendingAmount: { type: 'number', nullable: true }, orderTotalAmount: { type: 'number', nullable: true },
          vat: nullableString,
          updatedBy: { ...ref('NamedRef'), nullable: true } as object,
          line: { type: 'number', nullable: true }, currency: nullableString, municipality: nullableString,
          orderNumber: nullableString, receiptNumber: nullableString, observation: nullableString,
          originDestinationDrei: nullableString,
          ownerLegacyId: { ...nullableString, description: 'SF "Owner" Lookup(User,Group) - raw legacy id, no local FK' },
          praclo: nullableString, praptd: nullableString, prdgl: nullableString, province: nullableString,
          pruorg: nullableString, suss: nullableString, taxArea: nullableString, orderType: nullableString,
          receiptType: nullableString, takeLine: nullableString, uniqueCcpp: { ...nullableString, description: 'SF External Id' },
          userLegacyId: { ...nullableString, description: 'SF "User" - plain text despite the name, not a real lookup' },
          fiscalZone: nullableString,
        },
      },
      CcppInput: {
        type: 'object', required: ['product', 'status'],
        description: 'Body for POST/PUT /apps/{appId}/invoices/{invoiceId}/ccpp[/{ccppId}]. Only product and status are required.',
        properties: {
          product: { type: 'string', maxLength: 100 }, status: { type: 'string', maxLength: 50 },
          legalDocIssuer: nullableString, value: { type: 'number', nullable: true }, km: { type: 'number', nullable: true },
          tons: { type: 'number', nullable: true }, unitRate: { type: 'number', nullable: true },
          kmFc: { type: 'number', nullable: true }, tonsFc: { type: 'number', nullable: true },
          thirdJurisdiction: nullableString, ab: nullableString, aux: nullableString, bp: nullableString,
          closedQuantity: { type: 'number', nullable: true }, pendingQuantity: { type: 'number', nullable: true },
          totalQuantity: { type: 'number', nullable: true }, cc: nullableString, cia: nullableString,
          withholdingCode: nullableString, withholdingConcept: nullableString, matching: nullableString,
          account: nullableString, cuit: nullableString, lineDescription: nullableString, receiptDetail: nullableString,
          status1: nullableString, status2: nullableString, receiptDate: nullableString, gcia: nullableString,
          name: nullableString, iibbDestination: nullableString, iibbOrigin: nullableString,
          closedAmount: nullableString, lineAmount: { type: 'number', nullable: true }, matchedAmount: nullableString,
          pendingAmount: { type: 'number', nullable: true }, orderTotalAmount: { type: 'number', nullable: true },
          vat: nullableString, line: { type: 'number', nullable: true }, currency: nullableString,
          municipality: nullableString, orderNumber: nullableString, receiptNumber: nullableString,
          observation: nullableString, originDestinationDrei: nullableString, ownerLegacyId: nullableString,
          praclo: nullableString, praptd: nullableString, prdgl: nullableString, province: nullableString,
          pruorg: nullableString, suss: nullableString, taxArea: nullableString, orderType: nullableString,
          receiptType: nullableString, takeLine: nullableString, uniqueCcpp: nullableString,
          userLegacyId: nullableString, fiscalZone: nullableString,
        },
      },
      SourceEmail: {
        type: 'object', description: 'Email the invoice PDF was received through',
        properties: {
          id: { type: 'string', format: 'uuid' }, messageId: nullableString, fromName: nullableString,
          fromAddress: { type: 'string', example: 'facturacion@molinosagro.example' },
          to: { type: 'array', items: { type: 'string' } }, cc: { type: 'array', items: { type: 'string' } },
          subject: { type: 'string' }, body: { type: 'string', description: 'Plain text' },
          receivedAt: { type: 'string', format: 'date-time', nullable: true, description: 'UTC (ISO 8601); shown in the user\'s time zone', example: '2026-07-09T12:30:00.000Z' },
          attachments: { type: 'array', items: ref('Attachment') },
        },
      },
      InvoiceDetail: {
        allOf: [
          ref('InvoiceListItem'),
          {
            type: 'object',
            properties: {
              formattedInvoiceId: { type: 'string', example: '#IN-GP-1015' },
              applicationCode: { type: 'string' },
              firstInvoiceNumber: nullableString, secondInvoiceNumber: nullableString, vendorLegalName: { type: 'string' },
              invoiceDate: { type: 'string', format: 'date', nullable: true },
              expiryDays: { ...nullableString, example: '15 Days' },
              invoiceExpiryDate: { type: 'string', format: 'date-time', nullable: true, description: 'UTC (ISO 8601); shown in the user\'s time zone', example: '2026-07-17T21:07:00.000Z' },
              supportTeam: { type: 'boolean' }, preSettlementNumber: nullableString, creditNote: { type: 'boolean' },
              invoiceSubtotal: money, invoiceSubtotalWithTax: { ...money, nullable: true },
              invoiceNumber: { type: 'string', example: 'IN-GP-1015' },
              emailReceptionDateTime: { type: 'string', format: 'date-time', nullable: true, description: 'UTC (ISO 8601); shown in the user\'s time zone', example: '2026-09-21T15:09:00.000Z' },
              process: ref('NamedRef'), origin: ref('NamedRef'), destination: ref('NamedRef'),
              stage: { ...ref('NamedRef'), description: 'Current team (queue)' } as object,
              assignedUser: ref('NamedRef'),
              claimNumber: money, additionalInfo: nullableString, filenetId: nullableString,
              createdBy: { ...ref('NamedRef'), nullable: true } as object,
              updatedBy: { ...ref('NamedRef'), nullable: true, description: 'NULL until something writes app.invoices.updated_by' } as object,
              isManual: { type: 'boolean', description: 'true when the invoice has no app.invoice_external_refs row (did not come from an integration sync job)' },
              attachments: { type: 'array', items: ref('Attachment') },
              lineItems: { type: 'array', items: ref('LineItem') },
              ccpps: { type: 'array', items: ref('Ccpp') },
              sourceEmail: { ...ref('SourceEmail'), nullable: true } as object,
              sfFields: { ...ref('SfFields'), nullable: true } as object,
            },
          },
        ],
      },
      SfFields: {
        type: 'object',
        description:
          'Legacy Salesforce "GP Invoice" fields with no other home (gpp.invoice_sf_fields). Read-only: null until the invoice has a row; no write path yet.',
        properties: {
          invoice1a2aCancel: nullableString, firstInvoiceNumberCancel: nullableString, secondInvoiceNumberCancel: nullableString,
          abNumber: nullableString, accountingRegister: { type: 'number', nullable: true },
          codeOfImputation: nullableString, codeOfImputationStr: nullableString, gpCodeOfImputation: nullableString,
          costCenter: { type: 'number', nullable: true }, jdeNumber: nullableString, nroDeO6: nullableString,
          poNumber: nullableString, x1Number: nullableString, ownerLegacyId: nullableString, userLegacyId: nullableString,
          adjustmentApproval: nullableString, branchPlant: nullableString, center: nullableString, codeType: nullableString,
          drei: nullableString, adjustmentDoc: nullableString, installmentPayment: nullableString, invoiceType: nullableString,
          orderType: nullableString, pendingReason: nullableString, rejectReason: nullableString, subProcess: nullableString,
          area: nullableString, cbsObservation: nullableString, computationFormula: nullableString, expenseType: nullableString,
          adminObservation: nullableString, approvalObservation: nullableString, attachmentNameBeforeChange: nullableString,
          creditNoteComments: nullableString, distributionType: nullableString, notes: nullableString, observation: nullableString,
          rejectObservation: nullableString, clientEmail: nullableString,
          adminApprovedDate: { type: 'string', format: 'date-time', nullable: true },
          approvalDate: { type: 'string', format: 'date-time', nullable: true },
          caeExpirationDate: { type: 'string', format: 'date-time', nullable: true },
          processedDate: { type: 'string', format: 'date-time', nullable: true },
          rejectionDate: { type: 'string', format: 'date-time', nullable: true },
          caeNumber: { type: 'number', nullable: true }, exchangeRate: { type: 'number', nullable: true },
          paymentTerm: { type: 'number', nullable: true },
          isBoortmalInvoice: { type: 'boolean' }, buEmployeeApproverDone: { type: 'boolean' }, isDistribution: { type: 'boolean' },
          isDownloadedInvoice: { type: 'boolean' }, hasPo: { type: 'boolean' }, isHighPriority: { type: 'boolean' },
          isInvoicePaid: { type: 'boolean' }, needApproval: { type: 'boolean' }, poAttached: { type: 'boolean' },
          vipControlDone: { type: 'boolean' },
          updatedAt: { type: 'string', format: 'date-time', nullable: true },
          cantidad: { type: 'number', nullable: true },
          description: nullableString,
          rosCuitLegacyId: nullableString,
          dueDateInvoice: { type: 'string', format: 'date', nullable: true },
          producto: { ...nullableString, description: 'Invoice-level "Producto" picklist, distinct from ccpps[].producto' },
        },
      },
      PdfAttachmentInfo: {
        type: 'object',
        properties: {
          invoiceId: { type: 'string' }, appId: { type: 'string' }, pdfFileName: { type: 'string' }, pdfUrl: { type: 'string' },
          pdfTitle: nullableString, mimetype: { type: 'string' }, uploadedAt: { type: 'string', format: 'date-time', nullable: true, description: 'UTC (ISO 8601)' },
        },
      },
      InvoiceInput: {
        type: 'object',
        description: 'Required: vendorName, cuit, amount - except in the SJO app, where country, businessUnit, erp and idFiscal are required instead.',
        properties: {
          id: { type: 'string', maxLength: 60, description: 'Generated as INV-<PREFIX>-nnnnnn when omitted', example: 'INV-GP-8801' },
          vendorName: { type: 'string', maxLength: 255, example: 'Molinos Agro S.A.' },
          cuit: { type: 'string', pattern: '^\\d{2}-?\\d{8}-?\\d$', example: '30-50001234-9' },
          countryStation: { ...nullableString, description: '"CCC - Station Name"', example: 'ARG - Rosario Port' },
          invoice1a: { ...nullableString, example: '0001-000501' },
          invoice2a: { ...nullableString, example: '0001-000502' },
          amount: { oneOf: [{ type: 'number', minimum: 0 }, { type: 'string' }], example: '18500.00' },
          status: { ...status, deprecated: true, description: 'Ignored and not sent to the database: a new invoice starts in the application\'s initial workflow state (GP None; SJO, ROSPBU Indexing); every later move is a workflow transition' },
          receptionDate: { type: 'string', example: '2026-10-21', description: 'YYYY-MM-DD; defaults to today' },
          emailReceptionDate: { ...nullableString, example: '2026-10-21T13:00:00.000Z', description: 'ISO 8601 with Z or an offset (the UI sends the user\'s local time in UTC); a value without a zone is taken as UTC' },
          assignedUserId: { type: 'string', format: 'uuid', nullable: true, deprecated: true, description: 'Ignored on create (not sent to the database; the database checks who may assign): use PUT /apps/{appId}/invoices/{invoiceId}/assignees/{roleCode} after create' },
          country: { type: 'string', description: 'SJO: code or name (Configuration > Countries)', example: 'NIC' },
          businessUnit: { type: 'string', description: 'SJO: code or name (Configuration > Business Units)', example: 'CFN' },
          erp: { type: 'string', description: 'SJO: code or name (Configuration > ERP Systems)', example: 'JDE' },
          idFiscal: { type: 'string', maxLength: 30, description: 'SJO', example: '135266470' },
          abNumber: { ...nullableString, maxLength: 30, description: 'SJO', example: '39102783' },
          abName: { ...nullableString, maxLength: 255, description: 'SJO', example: 'CITIBANK NA' },
          flowTurnDown: { type: 'boolean', default: false, description: 'SJO; also accepts yes/no, x, 1/0' },
          criticalVendor: { type: 'boolean', default: false, description: 'SJO' },
          urgentInvoice: { type: 'boolean', default: false, description: 'SJO' },
        },
      },
      CreateInvoiceResponse: {
        type: 'object',
        properties: { message: { type: 'string' }, data: { type: 'object', properties: { id: { type: 'string' } } } },
      },
      BulkInvoiceRequest: {
        type: 'object', required: ['invoices'],
        properties: { invoices: { type: 'array', minItems: 1, maxItems: 500, items: ref('InvoiceInput') } },
      },
      BulkInvoiceResponse: {
        type: 'object',
        properties: { message: { type: 'string' }, count: { type: 'integer' }, data: { type: 'array', items: { type: 'string' } } },
      },
      AppSettings: {
        type: 'object',
        properties: {
          enableNotifications: { type: 'boolean' },
          maxInvoicesLimit: { type: 'integer', minimum: 0, description: 'Max invoices created per day for the app' },
        },
      },
      AppSettingsUpdate: {
        type: 'object', minProperties: 1,
        properties: { enableNotifications: { type: 'boolean' }, maxInvoicesLimit: { type: 'integer', minimum: 0, maximum: 100000 } },
      },
      TeamMember: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' }, name: { type: 'string' }, email: { type: 'string' }, alias: { type: 'string' },
          team: { type: 'string', example: 'Reception Team' },
        },
      },
      AppConfigResponse: {
        allOf: [
          ref('PageMeta'),
          {
            type: 'object',
            properties: {
              appId: { type: 'string' }, settings: ref('AppSettings'),
              teams: { type: 'array', items: { type: 'string' } },
              users: { type: 'array', items: ref('TeamMember') },
            },
          },
        ],
      },
      AddMemberRequest: {
        type: 'object', required: ['name', 'email'],
        properties: {
          name: { type: 'string' }, email: { type: 'string', format: 'email' },
          alias: { type: 'string', description: 'Defaults to the name lower-cased without spaces' },
          team: { type: 'string', default: 'Reception Team' },
        },
      },
      RemoveMembersRequest: {
        type: 'object', required: ['ids'],
        properties: { ids: { type: 'array', minItems: 1, maxItems: 500, items: { type: 'string', format: 'uuid' } } },
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' }, username: { type: 'string' }, name: { type: 'string' }, email: { type: 'string' },
          role: { type: 'string', enum: ['Admin', 'User'] }, status: { type: 'string', enum: ['Active', 'Suspended'] },
          authProvider: { type: 'string', enum: ['LOCAL', 'AD'] },
          assignedApps: { type: 'array', items: { type: 'string' }, example: ['GP', 'sjo'] },
          teamId: { type: 'string', format: 'uuid', nullable: true, description: 'The single team of the user (Settings > Configuration > Teams)' },
          teamName: { type: 'string', nullable: true },
        },
      },
      UserEnvelope: { type: 'object', properties: { message: { type: 'string' }, data: ref('User') } },
      CreateUserRequest: {
        type: 'object', required: ['name', 'email'],
        properties: {
          name: { type: 'string' }, email: { type: 'string', format: 'email' },
          username: { type: 'string', description: 'Defaults to the email' },
          role: { type: 'string', enum: ['Admin', 'User'], default: 'User', description: 'Case-insensitive' },
          authProvider: { type: 'string', enum: ['LOCAL', 'AD'], default: 'AD' },
          password: { type: 'string', format: 'password', minLength: 8, description: 'Required for LOCAL users' },
          assignedApps: { type: 'array', items: { type: 'string' }, default: [], example: ['GP', 'sjo'] },
          teamId: {
            type: 'string', format: 'uuid', nullable: true, default: null,
            description: 'One active team id from GET /api/master-data/teams/options (a user belongs to at most one team)',
          },
        },
      },
      UpdateUserRequest: {
        type: 'object', minProperties: 1,
        properties: {
          name: { type: 'string' }, email: { type: 'string', format: 'email' },
          role: { type: 'string', enum: ['Admin', 'User'] },
          status: { type: 'string', enum: ['Active', 'Suspended'] },
          assignedApps: { type: 'array', items: { type: 'string' } },
          teamId: {
            type: 'string', format: 'uuid', nullable: true,
            description: 'Moves the user to this team (must be active unless unchanged); null removes the team; omit to keep it',
          },
        },
      },
      Lookups: {
        type: 'object',
        properties: {
          vendors: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, cuit: { type: 'string' } } } },
          stations: { type: 'array', items: { type: 'string' } },
          statuses: {
            type: 'array', description: 'Active statuses in workflow order',
            items: { type: 'object', properties: { code: { type: 'string' }, name: { type: 'string' }, color: ref('StatusColor') } },
          },
          teams: { type: 'array', items: { type: 'string' } },
        },
      },
      NamedRef: { type: 'object', nullable: true, properties: { id: { type: 'string', format: 'uuid' }, name: { type: 'string' } } },
      Report: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          description: nullableString,
          ownership: { type: 'string', enum: ['mine', 'public'], description: 'mine = created by the signed-in user' },
          isPublic: { type: 'boolean' },
          isOwner: { type: 'boolean', description: 'The signed-in user created it: may Save / Delete' },
          reportType: ref('ReportKind'),
          definition: { allOf: [ref('ReportDefinition')], nullable: true, description: 'Details only (null in list rows)' },
          createdBy: { type: 'object', nullable: true, properties: { id: { type: 'string', format: 'uuid' }, name: { type: 'string' } } },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time', nullable: true, description: 'Details only' },
          isSubscribed: { type: 'boolean' },
          lastViewedAt: { type: 'string', format: 'date-time', nullable: true, description: 'The signed-in user\'s last view' },
        },
      },
      ReportKind: {
        type: 'string', enum: ['invoices', 'invoice-history'],
        description: 'invoices = one row per invoice; invoice-history = one row per field change of an invoice (audit history)',
      },
      ReportDefinition: {
        type: 'object', required: ['columns'],
        description: 'Field keys come from GET /apps/{appId}/reports/fields; the database checks them, the operators and the values (400).',
        properties: {
          columns: { type: 'array', minItems: 1, maxItems: 100, items: { type: 'string' }, example: ['invoice_code', 'status', 'vendor_name'] },
          filters: {
            type: 'array', maxItems: 30, description: 'All must match (AND)',
            items: {
              type: 'object', required: ['field', 'operator'],
              properties: {
                field: { type: 'string' },
                operator: {
                  type: 'string',
                  enum: ['equals', 'not-equals', 'contains', 'not-contains', 'starts-with', 'less-than', 'greater-than', 'less-or-equal', 'greater-or-equal', 'is-empty', 'is-not-empty'],
                  description: 'text: equals..starts-with; number / date / datetime (by day): equals, not-equals, less / greater; boolean: equals, not-equals; any: is-empty, is-not-empty',
                },
                value: { type: 'string', maxLength: 2000, description: 'Several values separated by commas = any of them (equals / contains / starts-with). Dates YYYY-MM-DD, booleans true / false.' },
              },
            },
          },
          show: { type: 'string', enum: ['all', 'mine'], default: 'all', description: 'mine = assigned to the user (invoice-history: changed by the user)' },
          dateField: { type: 'string', nullable: true, description: 'A date / datetime field of the time frame' },
          range: {
            type: 'string', default: 'all-time',
            enum: ['all-time', 'today', 'yesterday', 'this-week', 'last-week', 'this-month', 'last-month', 'this-quarter', 'last-quarter', 'this-year', 'last-year', 'last-7-days', 'last-30-days', 'last-60-days', 'last-90-days', 'last-120-days', 'custom'],
            description: 'Relative ranges are resolved on each run (database date, UTC); custom uses from / to',
          },
          from: { type: 'string', format: 'date', nullable: true },
          to: { type: 'string', format: 'date', nullable: true },
          groupBy: { type: 'string', nullable: true, description: '"Summarize information by": one field' },
          sortBy: { type: 'string', nullable: true, description: 'Default: the time frame date field (newest first), else the first column' },
          sortDir: { type: 'string', enum: ['asc', 'desc'], default: 'asc' },
        },
      },
      InvoiceViewDefinition: {
        type: 'object', required: ['columns'],
        description: 'A ReportDefinition of type invoices without groupBy (ignored). Field keys from GET /apps/{appId}/reports/fields?type=invoices.',
        properties: {
          columns: { type: 'array', minItems: 1, maxItems: 100, items: { type: 'string' }, example: ['invoice_code', 'status', 'vendor_name'] },
          filters: { type: 'array', maxItems: 30, items: { type: 'object' }, description: 'As ReportDefinition.filters; all must match' },
          show: { type: 'string', enum: ['all', 'mine'], default: 'all', description: 'mine = invoices assigned to the caller' },
          dateField: { type: 'string', nullable: true }, range: { type: 'string', default: 'all-time' },
          from: { type: 'string', format: 'date', nullable: true }, to: { type: 'string', format: 'date', nullable: true },
          sortBy: { type: 'string', nullable: true }, sortDir: { type: 'string', enum: ['asc', 'desc'], default: 'asc' },
        },
      },
      InvoiceViewInput: {
        type: 'object', required: ['name', 'definition'],
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 100 },
          isPublic: { type: 'boolean', default: false },
          definition: ref('InvoiceViewDefinition'),
        },
      },
      InvoiceView: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid', nullable: true, description: 'null = built-in "All Invoices"' },
          name: { type: 'string' },
          isBuiltIn: { type: 'boolean' },
          isPublic: { type: 'boolean' },
          isOwner: { type: 'boolean', description: 'Created by the caller (may edit / delete it)' },
          definition: ref('InvoiceViewDefinition'),
          createdBy: { type: 'object', nullable: true, properties: { id: { type: 'string', format: 'uuid' }, name: { type: 'string' } } },
          createdAt: { type: 'string', format: 'date-time', nullable: true },
          updatedAt: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      UserPreferences: {
        type: 'object',
        properties: {
          language: { type: 'string', enum: ['en', 'es'] },
          defaultViews: { type: 'object', additionalProperties: { type: 'string', format: 'uuid' }, description: 'Last invoice list view per app module slug (missing = "All Invoices")' },
        },
      },
      ReportField: {
        type: 'object',
        properties: {
          key: { type: 'string', example: 'vendor_name' },
          label: { type: 'string', example: 'Vendor Name' },
          type: { type: 'string', enum: ['text', 'number', 'date', 'datetime', 'boolean'] },
          group: { type: 'string', enum: ['history', 'invoice', 'app'] },
        },
      },
      ReportColumn: {
        type: 'object',
        properties: { key: { type: 'string' }, label: { type: 'string' }, type: { type: 'string', enum: ['text', 'number', 'date', 'datetime', 'boolean'] } },
      },
      ReportRun: {
        type: 'object',
        properties: {
          columns: { type: 'array', items: ref('ReportColumn') },
          groupBy: { allOf: [ref('ReportColumn')], nullable: true },
          groups: {
            type: 'array', nullable: true, description: 'Counts of the whole result per group value, in order (at most 1000)',
            items: { type: 'object', properties: { value: {}, count: { type: 'integer' } } },
          },
          data: {
            type: 'array', description: 'Rows keyed by field key (dates YYYY-MM-DD, timestamps ISO 8601, numbers as numbers); the group field is included when grouped',
            items: { type: 'object', additionalProperties: true },
          },
          totalItems: { type: 'integer' }, totalPages: { type: 'integer' }, page: { type: 'integer' }, limit: { type: 'integer' },
        },
      },
      InvoiceAuditEvent: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          action: { type: 'string', enum: ['Created', 'Updated', 'Deleted'] },
          changedAt: { type: 'string', format: 'date-time', example: '2026-11-24T13:05:00.000Z' },
          user: {
            type: 'object', nullable: true, description: 'null = system (sync, mailbox)',
            properties: { id: { type: 'string', format: 'uuid', nullable: true }, name: { type: 'string', nullable: true } },
          },
          changes: {
            type: 'array', description: 'Changed fields of an update (empty for Created / Deleted)',
            items: {
              type: 'object',
              properties: {
                field: { type: 'string', description: 'Column name (snake_case)', example: 'status' },
                oldValue: { type: 'string', nullable: true, example: 'Pending' },
                newValue: { type: 'string', nullable: true, example: 'Approved' },
              },
            },
          },
        },
      },
      InvoiceDetailsInput: {
        type: 'object',
        properties: {
          processId: { type: 'string', format: 'uuid', nullable: true, description: 'Active process (Configuration > Processes)' },
          originCityId: { type: 'string', format: 'uuid', nullable: true },
          destinationCityId: { type: 'string', format: 'uuid', nullable: true },
          claimNumber: { type: 'number', minimum: 0, default: 0 },
          additionalInfo: { ...nullableString, maxLength: 1000 },
          assignedUserId: { description: 'No longer accepted (400): use PUT /apps/{appId}/invoices/{invoiceId}/assignees/ASSIGNED_USER', nullable: true },
          sjoFields: {
            type: 'object', description: 'SJO invoices only; omit to leave the SJO fields unchanged',
            required: ['countryId', 'businessUnitId', 'erpSystemId', 'idFiscal'],
            properties: {
              countryId: { type: 'string', format: 'uuid' }, businessUnitId: { type: 'string', format: 'uuid' }, erpSystemId: { type: 'string', format: 'uuid' },
              idFiscal: { type: 'string', maxLength: 30 }, abNumber: { ...nullableString, maxLength: 30 },
              abName: { ...nullableString, maxLength: 255 },
              flowTurnDown: { type: 'boolean' }, criticalVendor: { type: 'boolean' }, urgentInvoice: { type: 'boolean' },
            },
          },
        },
      },
      StatusColor: { type: 'string', enum: ['warning', 'info', 'success', 'danger', 'neutral'], description: 'Status pill style' },
      MasterDataEntity: {
        type: 'object',
        properties: {
          entity: { type: 'string', example: 'states' }, label: { type: 'string', example: 'State' },
          parentEntity: { type: 'string', nullable: true, example: 'countries' },
          codeRequired: { type: 'boolean' }, hasColor: { type: 'boolean' },
        },
      },
      MasterDataItem: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' }, code: nullableString, name: { type: 'string' }, description: nullableString,
          parentId: { type: 'string', format: 'uuid', nullable: true }, parentName: nullableString,
          color: { ...nullableString, description: 'Statuses only: warning | info | success | danger | neutral' },
          sortOrder: { type: 'integer' }, isActive: { type: 'boolean' },
          updatedAt: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      MasterDataOption: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' }, code: nullableString, name: { type: 'string' },
          parentId: { type: 'string', format: 'uuid', nullable: true }, color: nullableString,
        },
      },
      MasterDataInput: {
        type: 'object', required: ['name'],
        properties: {
          code: { ...nullableString, maxLength: 30, description: 'Required for countries, business units, statuses and processes' },
          name: { type: 'string', maxLength: 150 },
          description: { ...nullableString, maxLength: 500 },
          parentId: { type: 'string', format: 'uuid', nullable: true, description: 'Required for states (country) and cities (state)' },
          color: { ...nullableString, description: 'Statuses only: warning | info | success | danger | neutral' },
          sortOrder: { type: 'integer', minimum: 0, default: 0 },
          isActive: { type: 'boolean', default: true },
        },
      },
      MasterDataEnvelope: { type: 'object', properties: { message: { type: 'string' }, data: ref('MasterDataItem') } },
      AppModuleOption: {
        type: 'object', required: ['slug', 'name', 'applicationCode'],
        properties: {
          slug: { type: 'string', example: 'gp-tool', description: 'Module route slug; the value of a mailbox `moduleSlug`' },
          name: { type: 'string', example: 'GP Tool' },
          applicationCode: { type: 'string', example: 'GP' },
        },
      },
      Mailbox: {
        type: 'object',
        required: ['id', 'address', 'folder', 'moduleSlug', 'moduleName', 'isActive', 'lastPolledAt', 'lastError', 'createdAt', 'updatedAt'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          address: { type: 'string', format: 'email', example: 'invoices@cargill.com' },
          folder: { type: 'string', example: 'inbox' },
          moduleSlug: { type: 'string', example: 'gp-tool', description: 'Target application module' },
          moduleName: { type: 'string', example: 'GP Tool' },
          isActive: { type: 'boolean', description: 'Only active mailboxes are polled' },
          lastPolledAt: { type: 'string', format: 'date-time', nullable: true, description: 'null = not polled yet (also after an address / folder change)' },
          lastError: { ...nullableString, description: 'Error of the last poll; null after a successful poll' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
      },
      MailboxInput: {
        type: 'object', required: ['address', 'moduleSlug'],
        properties: {
          address: { type: 'string', format: 'email', maxLength: 255, description: 'Stored lowercased' },
          folder: {
            type: 'string', maxLength: 255, default: 'inbox', pattern: '^[A-Za-z0-9=_+\\-.]+$',
            description: "A Graph well-known folder name (e.g. 'inbox') or a folder id; paths with '/' are rejected",
          },
          moduleSlug: { type: 'string', maxLength: 100, example: 'gp-tool', description: 'An active module from GET /app-modules' },
          isActive: { type: 'boolean', default: true },
        },
      },
      MailboxUpdate: {
        description: 'Full replace: all four fields are required',
        allOf: [ref('MailboxInput'), { type: 'object', required: ['address', 'folder', 'moduleSlug', 'isActive'] }],
      },
      MailboxEnvelope: { type: 'object', properties: { message: { type: 'string' }, data: ref('Mailbox') } },
      MailboxEmailListItem: {
        type: 'object',
        required: ['id', 'mailboxId', 'mailboxAddress', 'moduleSlug', 'moduleName', 'fromName', 'fromAddress', 'subject', 'receivedAt',
          'attachmentCount', 'status', 'statusNote', 'invoiceId'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          mailboxId: { type: 'string', format: 'uuid' },
          mailboxAddress: { type: 'string', example: 'invoices@cargill.com' },
          moduleSlug: { type: 'string', example: 'gp-tool' },
          moduleName: { type: 'string', example: 'GP Tool' },
          fromName: { ...nullableString, example: 'ACME Billing' },
          fromAddress: { ...nullableString, example: 'billing@acme.com' },
          subject: { type: 'string', description: 'May be empty' },
          receivedAt: { type: 'string', format: 'date-time' },
          attachmentCount: { type: 'integer', description: 'PDFs saved from the email' },
          status: { type: 'string', enum: ['New', 'Processed', 'Ignored', 'Failed'] },
          statusNote: { ...nullableString, description: 'Why it failed, or the note given when it was ignored' },
          invoiceId: { type: 'string', format: 'uuid', nullable: true, description: 'Set when an invoice was created from the email' },
        },
      },
      MailboxAttachmentLink: {
        type: 'object', required: ['id', 'fileName', 'size', 'url'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          fileName: { type: 'string', example: 'INV-0001.pdf', description: 'Original name chosen by the sender' },
          size: { ...nullableString, example: '245 KB', description: 'Display size, same format as invoice attachments' },
          url: { type: 'string', description: 'Signed, short-lived URL: /api/files/mailbox-attachments/{id}?expires=&sig=' },
        },
      },
      MailboxEmailDetail: {
        allOf: [
          ref('MailboxEmailListItem'),
          {
            type: 'object', required: ['to', 'cc', 'body', 'createdAt', 'updatedAt', 'attachments'],
            properties: {
              to: { type: 'array', items: { type: 'string' }, example: ['invoices@cargill.com'] },
              cc: { type: 'array', items: { type: 'string' } },
              body: { type: 'string', description: 'Plain text only; may be empty' },
              createdAt: { type: 'string', format: 'date-time' },
              updatedAt: { type: 'string', format: 'date-time' },
              attachments: { type: 'array', items: ref('MailboxAttachmentLink') },
            },
          },
        ],
      },
      MailboxEmailStatusUpdate: {
        type: 'object', required: ['status'],
        properties: {
          status: { type: 'string', enum: ['New', 'Ignored'] },
          note: { type: 'string', maxLength: 1000, nullable: true, description: 'Optional (e.g. why it was ignored); trimmed, empty = none' },
        },
      },
      MailboxOption: {
        type: 'object', required: ['id', 'address', 'folder', 'moduleSlug', 'moduleName'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          address: { type: 'string', example: 'invoices@cargill.com' },
          folder: { type: 'string', example: 'inbox' },
          moduleSlug: { type: 'string', example: 'gp-tool' },
          moduleName: { type: 'string', example: 'GP Tool' },
        },
      },
      ...integrationSchemas,
      ...workflowSchemas,
    },
  },
} as const;
