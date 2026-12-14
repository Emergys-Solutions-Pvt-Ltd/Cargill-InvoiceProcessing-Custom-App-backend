/**
 * OpenAPI paths + schemas of the workflow configuration (/api/apps/{appId}/workflow/...) and the status engine
 * (/api/apps/{appId}/invoices/{invoiceId}/workflow-options, transitions, field-access, status-history, assignees).
 * Merged into openapi.ts. Keep in sync with modules/common/workflow/*.controller.ts.
 */
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema: object, description = 'OK') => ({ description, content: { 'application/json': { schema } } });
const body = (schema: object) => ({ required: true, content: { 'application/json': { schema } } });
const errors = (...codes: number[]) =>
  Object.fromEntries(codes.map((c) => [String(c), { $ref: `#/components/responses/Error${c}` }]));
const uuid = { type: 'string', format: 'uuid' };
const nullableUuid = { type: 'string', format: 'uuid', nullable: true };
const nullableString = { type: 'string', nullable: true };
const dateTime = { type: 'string', format: 'date-time' };
const envelope = (schema: string) => json({ type: 'object', properties: { message: { type: 'string' }, data: ref(schema) } });
const list = (schema: string) => json({ type: 'object', properties: { data: { type: 'array', items: ref(schema) } } });
const pagedList = (schema: string) => json({
  allOf: [ref('PageMeta'), { type: 'object', properties: { data: { type: 'array', items: ref(schema) } } }],
});
const message = json({ type: 'object', properties: { message: { type: 'string' } } });

const tag = ['Workflow'];
const engineTag = ['Workflow engine'];
const app = { $ref: '#/components/parameters/AppId' };
const invoice = { $ref: '#/components/parameters/InvoiceId' };
const rowId = { name: 'id', in: 'path', required: true, schema: uuid };
const includeInactive = { name: 'includeInactive', in: 'query', schema: { type: 'boolean', default: false } };
const page = { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } };
const limit = { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 200, default: 50 } };
const queryUuid = (name: string) => ({ name, in: 'query', schema: uuid });

export const workflowTags = [
  {
    name: 'Workflow',
    description: 'Settings > Workflow configuration of an application: teams, roles, statuses / stages, transitions, field access (admin only). '
      + 'Rows are never removed: DELETE deactivates, PUT { isActive: true } re-activates. The database validates every value (400 / 404 / 409 with its message).',
  },
  {
    name: 'Workflow engine',
    description: 'Status moves of an invoice. The server decides what is allowed (role, team, status, guards, version); the page only shows the options. '
      + 'Acting user = the signed-in user. An invoice is moved only through POST .../transitions.',
  },
];

/** CRUD paths of one configuration entity: GET list, POST create, PUT update, DELETE deactivate. */
const crud = (path: string, name: string, item: string, input: string, update: string, opts: { listParams?: object[]; paged?: boolean; noUpdate?: boolean } = {}) => ({
  [`/apps/{appId}/workflow/${path}`]: {
    parameters: [app],
    get: {
      tags: tag, summary: `List ${name}`,
      parameters: opts.listParams ?? [includeInactive],
      responses: { 200: opts.paged ? pagedList(item) : list(item), ...errors(400, 401, 403, 404) },
    },
    post: {
      tags: tag, summary: `Add ${name}`, requestBody: body(ref(input)),
      responses: { 201: envelope(item), ...errors(400, 401, 403, 404, 409) },
    },
  },
  [`/apps/{appId}/workflow/${path}/{id}`]: {
    parameters: [app, rowId],
    put: {
      tags: tag, summary: `Update ${name} (send only the keys to change; a key left out keeps its value)`, requestBody: body(ref(update)),
      responses: { 200: envelope(item), ...errors(400, 401, 403, 404, 409) },
    },
    delete: {
      tags: tag, summary: `Deactivate ${name}`,
      responses: { 200: message, ...errors(401, 403, 404) },
    },
  },
});

export const workflowPaths = {
  '/apps/{appId}/workflow/settings': {
    parameters: [app],
    get: {
      tags: tag, summary: 'Workflow settings: accessVersion changes whenever any configuration row changes (cache key)',
      responses: { 200: json(ref('WorkflowSettings')), ...errors(401, 403, 404) },
    },
  },
  ...crud('teams', 'a team of the application (a global team linked to it)', 'WorkflowTeam', 'WorkflowTeamInput', 'WorkflowTeamUpdate'),
  '/apps/{appId}/workflow/processes': {
    parameters: [app],
    get: {
      tags: tag, summary: 'List the processes (GP) / invoice types (SJO, ROSPBU) of the application',
      parameters: [includeInactive],
      responses: { 200: list('WorkflowProcess'), ...errors(401, 403, 404) },
    },
    post: {
      tags: tag, summary: 'Link (or re-activate) a process',
      requestBody: body({ type: 'object', required: ['processId'], properties: { processId: uuid, sortOrder: { type: 'integer', default: 0 } } }),
      responses: { 201: envelope('WorkflowProcess'), ...errors(400, 401, 403, 404) },
    },
  },
  '/apps/{appId}/workflow/processes/{id}': {
    parameters: [app, rowId],
    put: {
      tags: tag, summary: 'Activate or deactivate a process (id as GET /processes returns it)',
      requestBody: body({ type: 'object', required: ['isActive'], properties: { isActive: { type: 'boolean' } } }),
      responses: { 200: message, ...errors(400, 401, 403, 404) },
    },
    delete: {
      tags: tag, summary: 'Deactivate a process for this application',
      responses: { 200: message, ...errors(401, 403, 404) },
    },
  },
  ...crud('roles', 'a role', 'WorkflowRole', 'WorkflowRoleInput', 'WorkflowRoleUpdate'),
  ...crud('states', 'a status / GP stage', 'WorkflowState', 'WorkflowStateInput', 'WorkflowStateUpdate', {
    listParams: [includeInactive, { name: 'kind', in: 'query', schema: { type: 'string', enum: ['STATUS', 'STAGE'] } }],
  }),
  ...crud('transitions', 'a transition (who may move an invoice from which status to which)', 'WorkflowTransition', 'WorkflowTransitionInput', 'WorkflowTransitionUpdate', {
    paged: true,
    listParams: [
      queryUuid('actorRoleId'), queryUuid('fromStateId'), queryUuid('toStateId'), queryUuid('processId'),
      { name: 'search', in: 'query', schema: { type: 'string' } }, includeInactive, page, limit,
    ],
  }),
  ...crud('field-access', 'a field access rule', 'FieldAccessRule', 'FieldAccessRuleInput', 'FieldAccessRuleUpdate', {
    paged: true,
    listParams: [
      { name: 'screen', in: 'query', schema: { type: 'string' } }, { name: 'fieldKey', in: 'query', schema: { type: 'string' } },
      queryUuid('roleId'), queryUuid('stateId'),
      { name: 'source', in: 'query', schema: { type: 'string' }, description: 'e.g. page_logic, admin' },
      { name: 'isProvisional', in: 'query', schema: { type: 'boolean' } }, includeInactive, page, limit,
    ],
  }),
  '/apps/{appId}/workflow/members': {
    parameters: [app],
    get: {
      tags: tag, summary: 'Members of the application: one row per team link, with the roles the team gives (roles are not stored per user)',
      parameters: [queryUuid('teamId'), { name: 'roleCode', in: 'query', schema: { type: 'string', example: 'INDEXING' } }, { name: 'search', in: 'query', schema: { type: 'string' }, description: 'Name, e-mail or alias contains' }, page, { ...limit, schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 } }],
      responses: { 200: pagedList('AppMember'), ...errors(400, 401, 403, 404) },
    },
    post: {
      tags: tag, summary: 'Add a user to a team of the application (one call per team; 409 only for the same team twice)',
      requestBody: body({ type: 'object', required: ['name', 'email', 'team'], properties: { name: { type: 'string' }, email: { type: 'string', format: 'email' }, alias: { type: 'string' }, team: { type: 'string', description: 'Team NAME as GET /members returns it in team' } } }),
      responses: { 201: json({ type: 'object', properties: { message: { type: 'string' }, data: { type: 'object', properties: { id: uuid, name: { type: 'string' }, email: { type: 'string' }, alias: { type: 'string' }, team: { type: 'string' } } } } }), ...errors(400, 401, 403, 404, 409) },
    },
  },
  '/apps/{appId}/workflow/members/{id}': {
    parameters: [app, rowId],
    delete: {
      tags: tag, summary: 'Remove one team link (the id GET /members returns); the user\'s other teams stay',
      responses: { 200: message, ...errors(400, 401, 403, 404) },
    },
  },
  '/apps/{appId}/workflow/audit': {
    parameters: [app],
    get: {
      tags: tag, summary: 'Change log of the workflow configuration, newest first',
      parameters: [page, limit],
      responses: { 200: pagedList('WorkflowConfigAudit'), ...errors(400, 401, 403, 404) },
    },
  },

  // ---- Engine ----
  '/apps/{appId}/invoices/{invoiceId}/workflow-options': {
    parameters: [app, invoice],
    get: {
      tags: engineTag, summary: 'What the signed-in user may do with the invoice now',
      description: 'The status drop-down. Quote rowVersion as expectedVersion when moving. Options are computed per request from the configuration; '
        + 'the move is checked again on POST .../transitions.',
      responses: { 200: json(ref('WorkflowOptions')), ...errors(401, 403, 404) },
    },
  },
  '/apps/{appId}/invoices/{invoiceId}/transitions': {
    parameters: [app, invoice],
    post: {
      tags: engineTag, summary: 'Move the invoice (the only way to change its status)',
      description: 'Send transitionId from workflow-options (or toStatus when only one action leads there) and the rowVersion you read. '
        + '400 = not allowed for this user, or a required value is missing (the message names it); 404 = not found; 409 = the invoice changed since '
        + 'expectedVersion (reload it).',
      requestBody: body(ref('TransitionRequest')),
      responses: { 200: envelope('TransitionResult'), ...errors(400, 401, 403, 404, 409) },
    },
  },
  '/apps/{appId}/invoices/{invoiceId}/field-access': {
    parameters: [app, invoice],
    get: {
      tags: engineTag, summary: 'EDITABLE / READ_ONLY / HIDDEN / REQUIRED per field for the signed-in user One row per field the screen knows (GP invoice_details: every catalog field, 108); a row with isDefault true got the screen default, which is HIDDEN for GP invoice_details (do not draw the field; if a whole section has no visible field, hide its header too) and READ_ONLY on other apps / screens. A field not listed at all is READ_ONLY. The app role Admin passes everything: every listed field is EDITABLE and admin is true. fieldKey is the invoice column name (snake_case).',
      parameters: [{ name: 'screen', in: 'query', schema: { type: 'string', default: 'invoice_details' } }],
      responses: { 200: json(ref('FieldAccessResult')), ...errors(400, 401, 403, 404) },
    },
  },
  '/apps/{appId}/invoices/{invoiceId}/status-history': {
    parameters: [app, invoice],
    get: {
      tags: engineTag, summary: 'Every status / stage / team move of the invoice, oldest first',
      responses: { 200: list('StatusHistoryEntry'), ...errors(401, 403, 404) },
    },
  },
  '/apps/{appId}/invoices/{invoiceId}/assignees/{roleCode}': {
    parameters: [app, invoice, { name: 'roleCode', in: 'path', required: true, schema: { type: 'string', example: 'CODING_USER' }, description: 'CODING_USER, APPROVAL_USER, BU_USER or ASSIGNED_USER' }],
    put: {
      tags: engineTag, summary: 'Set or clear the invoice\'s user for an assignee role (an admin, or a user whose non-ANY_USER role holds the invoice now; the database refuses others with 400)',
      requestBody: body({ type: 'object', required: ['userId'], properties: { userId: { ...nullableUuid, description: 'null clears' } } }),
      responses: { 200: message, ...errors(400, 401, 403, 404) },
    },
  },
};

const teamType = { type: 'string', enum: ['WORK', 'APPROVER', 'EXCEPTION', 'SUPER_USER', 'READ_ONLY'] };
const roleKind = { type: 'string', enum: ['TEAM', 'ASSIGNEE', 'SUPER_USER', 'ANY_USER', 'SYSTEM'] };
const actionKind = { type: 'string', enum: ['STATUS_CHANGE', 'APPROVE', 'REJECT', 'RETURN', 'PREVIOUS_TEAM', 'SYSTEM'] };
const access = { type: 'string', enum: ['EDITABLE', 'READ_ONLY', 'HIDDEN', 'REQUIRED'], description: 'REQUIRED = editable and must be filled' };
const ruleCondition = { type: 'object', nullable: true, additionalProperties: true, description: 'When the rule applies; keys AND-ed, null = always. Keys: process, status, ownerTeam (string lists), fieldSet (string), fieldEmpty (string list), fieldIn (object of lists), not (object). The database validates keys and values.' };
const partial = (name: string) => ({ ...ref(name), description: 'Same keys as the create body, all optional; at least one is required' });

export const workflowSchemas = {
  WorkflowSettings: {
    type: 'object',
    properties: { applicationCode: { type: 'string' }, accessVersion: { type: 'integer' }, alwaysOfferCurrentStatus: { type: 'boolean' } },
  },
  WorkflowTeam: {
    type: 'object',
    properties: {
      id: { ...uuid, description: 'Link id (use it in PUT / DELETE)' }, teamId: uuid, teamCode: nullableString, teamName: { type: 'string' },
      teamType, sortOrder: { type: 'integer' }, isActive: { type: 'boolean' },
    },
  },
  WorkflowTeamInput: {
    type: 'object', required: ['teamId', 'teamType'],
    properties: { teamId: { ...uuid, description: 'A team of Configuration > Teams' }, teamType, sortOrder: { type: 'integer' }, isActive: { type: 'boolean' } },
  },
  WorkflowTeamUpdate: partial('WorkflowTeamInput'),
  AppMember: {
    type: 'object',
    properties: {
      id: { ...uuid, description: 'Team link id (use it in DELETE)' }, userId: nullableUuid, name: { type: 'string' }, email: { type: 'string' }, alias: nullableString,
      teamId: uuid, team: { type: 'string' }, roleCodes: { type: 'array', items: { type: 'string' } }, roleNames: { type: 'array', items: { type: 'string' } }, createdAt: dateTime,
    },
  },
  WorkflowProcess: {
    type: 'object',
    properties: { id: { ...uuid, description: 'Process id (Configuration > Processes)' }, code: { type: 'string' }, name: { type: 'string' }, isActive: { type: 'boolean', description: 'Process and its link to this application are both active' } },
  },
  WorkflowRole: {
    type: 'object',
    properties: {
      id: uuid, code: { type: 'string', example: 'CODING_USER' }, name: { type: 'string' }, roleKind, teamId: nullableUuid, teamName: nullableString,
      assigneeSource: nullableString, precedence: { type: 'integer', description: 'The first role of the user with matching rows wins' },
      inheritsOwnerTeamRules: { type: 'boolean' }, isActive: { type: 'boolean' },
    },
  },
  WorkflowRoleInput: {
    type: 'object', required: ['code', 'name', 'roleKind'],
    properties: {
      code: { type: 'string', maxLength: 40 }, name: { type: 'string', maxLength: 150 }, roleKind, teamId: nullableUuid,
      assigneeSource: { ...nullableString, maxLength: 20 }, precedence: { type: 'integer' }, inheritsOwnerTeamRules: { type: 'boolean' }, isActive: { type: 'boolean' },
    },
  },
  WorkflowRoleUpdate: partial('WorkflowRoleInput'),
  WorkflowState: {
    type: 'object',
    properties: {
      id: uuid, statusCode: { type: 'string', maxLength: 60, example: 'Pending OF Creation' }, name: { type: 'string' }, kind: { type: 'string', enum: ['STATUS', 'STAGE'] },
      isInitial: { type: 'boolean' }, isClosed: { type: 'boolean' }, defaultOwnerTeamId: nullableUuid, defaultOwnerTeamName: nullableString,
      color: nullableString, sortOrder: { type: 'integer' }, isActive: { type: 'boolean' },
    },
  },
  WorkflowStateInput: {
    type: 'object', required: ['statusCode', 'kind'],
    properties: {
      statusCode: { type: 'string', maxLength: 60, description: 'A code of Configuration > Statuses' }, kind: { type: 'string', enum: ['STATUS', 'STAGE'] },
      isInitial: { type: 'boolean' }, isClosed: { type: 'boolean' }, defaultOwnerTeamId: nullableUuid, color: { ...nullableString, maxLength: 20 },
      sortOrder: { type: 'integer' }, isActive: { type: 'boolean' },
    },
  },
  WorkflowStateUpdate: partial('WorkflowStateInput'),
  WorkflowTransition: {
    type: 'object',
    properties: {
      id: uuid, actorRoleId: uuid, actorRoleCode: { type: 'string' }, fromStateId: { ...nullableUuid, description: 'null = any status' }, fromStatus: nullableString,
      processId: nullableUuid, processName: nullableString, path: { type: 'string', enum: ['NORMAL', 'TURN_DOWN'], nullable: true }, countryId: nullableUuid,
      ownerTeamId: { ...nullableUuid, description: 'The invoice must be owned by this team' }, ownerTeamName: nullableString, actionKind,
      toStateId: uuid, toStatus: { type: 'string' }, toStageId: nullableUuid, toStage: nullableString,
      guardCodes: { type: 'array', items: { type: 'string' }, description: 'Conditions that must hold (payload value or invoice column), e.g. CODING_COMPLETE' },
      nextOwnerTeamId: nullableUuid, nextOwnerTeamName: nullableString, requiresAssigneeRoleId: nullableUuid,
      clearsAssigneeRoleIds: { type: 'array', items: uuid }, setFlags: { type: 'object', nullable: true, additionalProperties: true },
      sortOrder: { type: 'integer' }, sourceRef: { ...nullableString, example: 'GP-BRD 5.4.7 r9' }, notes: nullableString, reopensClosed: { type: 'boolean', description: 'May start from a closed status (ROSPBU Super User reopen to Pending VIP); every other rule from a closed status is refused' }, isActive: { type: 'boolean' },
    },
  },
  WorkflowTransitionInput: {
    type: 'object', required: ['actorRoleId', 'actionKind', 'toStateId'],
    properties: {
      actorRoleId: uuid, fromStateId: nullableUuid, processId: nullableUuid, path: { type: 'string', enum: ['NORMAL', 'TURN_DOWN'], nullable: true }, countryId: nullableUuid,
      ownerTeamId: nullableUuid, actionKind, toStateId: uuid, toStageId: nullableUuid, guardCodes: { type: 'array', items: { type: 'string', maxLength: 60 } },
      nextOwnerTeamId: nullableUuid, requiresAssigneeRoleId: nullableUuid, clearsAssigneeRoleIds: { type: 'array', items: uuid },
      setFlags: { type: 'object', nullable: true, additionalProperties: true }, sortOrder: { type: 'integer' },
      sourceRef: { ...nullableString, maxLength: 100 }, notes: { ...nullableString, maxLength: 500 }, reopensClosed: { type: 'boolean', default: false, description: 'Only valid on a rule that starts from a closed status' }, isActive: { type: 'boolean' },
    },
  },
  WorkflowTransitionUpdate: partial('WorkflowTransitionInput'),
  FieldAccessRule: {
    type: 'object',
    properties: {
      id: uuid, screen: { type: 'string', example: 'invoice_details' }, fieldKey: { type: 'string' }, roleId: { ...nullableUuid, description: 'null = any role' }, roleCode: nullableString,
      stateId: { ...nullableUuid, description: 'null = any status' }, statusCode: nullableString, access, condition: ruleCondition, source: nullableString, sourceNote: nullableString, isProvisional: { type: 'boolean' }, sourceRef: nullableString, isActive: { type: 'boolean' },
    },
  },
  FieldAccessRuleInput: {
    type: 'object', required: ['screen', 'fieldKey', 'access'],
    properties: {
      screen: { type: 'string', maxLength: 50 }, fieldKey: { type: 'string', maxLength: 100 }, roleId: nullableUuid, stateId: nullableUuid, access, condition: ruleCondition,
      source: { type: 'string', maxLength: 20 }, sourceNote: { ...nullableString, maxLength: 1000 }, isProvisional: { type: 'boolean' },
      sourceRef: { ...nullableString, maxLength: 100 }, isActive: { type: 'boolean' },
    },
  },
  FieldAccessRuleUpdate: partial('FieldAccessRuleInput'),
  WorkflowConfigAudit: {
    type: 'object',
    properties: {
      id: uuid, tableName: { type: 'string' }, rowId: uuid, action: { type: 'string', enum: ['I', 'U', 'D'] },
      oldRow: { type: 'object', nullable: true, additionalProperties: true }, newRow: { type: 'object', nullable: true, additionalProperties: true },
      actorUserId: nullableUuid, actorName: nullableString, createdAt: dateTime,
    },
  },

  WorkflowOption: {
    type: 'object',
    properties: {
      transitionId: { ...uuid, description: 'Send this to POST .../transitions' }, actionKind, actingRole: { type: 'string', description: 'The role the user acts in for this option' },
      toStatus: { type: 'string' }, toStatusName: { type: 'string' }, toStage: nullableString, nextTeamId: nullableUuid, nextTeamName: nullableString,
      guardCodes: { type: 'array', items: { type: 'string' }, description: 'Values the move needs in payload (or on the invoice)' },
      requiresAssigneeRole: { ...nullableString, description: 'e.g. CODING_USER: send payload.assignees.<role> or set it first' },
      isCurrent: { type: 'boolean', description: 'The invoice\'s present status (shown selected; a comment-only save)' },
    },
  },
  WorkflowOptions: {
    type: 'object',
    properties: {
      status: { type: 'string' }, rowVersion: { type: 'integer', description: 'Quote as expectedVersion' },
      options: { type: 'array', items: ref('WorkflowOption') },
    },
  },
  TransitionPayload: {
    type: 'object', additionalProperties: false,
    description: 'Unknown keys are rejected with 400. Which values a move needs is decided by the engine (see guardCodes of the option).',
    properties: {
      comment: { type: 'string', maxLength: 2000 }, codingComplete: { type: 'boolean' }, skipApproval: { type: 'boolean' }, poComplete: { type: 'boolean' },
      allPosApproved: { type: 'boolean' }, vipControlDone: { type: 'boolean' }, numeroDocumento: { type: 'string', maxLength: 60 },
      pendingReason: { type: 'string', maxLength: 200 }, rejectReason: { type: 'string', maxLength: 200 },
      assignees: { type: 'object', additionalProperties: uuid, description: 'Role code -> user id, e.g. { "CODING_USER": "<uuid>" }' },
    },
  },
  TransitionRequest: {
    type: 'object', required: ['expectedVersion'],
    description: 'Exactly one of transitionId / toStatus',
    properties: {
      transitionId: uuid, toStatus: { type: 'string', maxLength: 60 },
      expectedVersion: { type: 'integer', minimum: 1, description: 'rowVersion the page read' }, payload: ref('TransitionPayload'),
    },
  },
  TransitionResult: {
    type: 'object',
    properties: {
      id: { type: 'string', example: 'INV-GP-9001' }, status: { type: 'string' }, workflowStage: nullableString, teamId: nullableUuid, assignedUserId: nullableUuid,
      rowVersion: { type: 'integer', description: 'The new version' }, historyId: nullableUuid,
    },
  },
  FieldAccessResult: {
    type: 'object',
    properties: {
      screen: { type: 'string' },
      admin: { type: 'boolean', description: 'true = the signed-in user is an Admin: all listed fields are EDITABLE' },
      fields: { type: 'array', items: { type: 'object', properties: { fieldKey: { type: 'string' }, access, isDefault: { type: 'boolean', description: 'true = no rule matched: access is the screen default (HIDDEN for GP and SJO invoice_details, READ_ONLY elsewhere)' } } } },
    },
  },
  StatusHistoryEntry: {
    type: 'object',
    properties: {
      id: uuid, fromStatus: nullableString, toStatus: { type: 'string' }, fromStage: nullableString, toStage: nullableString,
      fromTeam: { type: 'object', nullable: true, properties: { id: uuid, name: nullableString } },
      toTeam: { type: 'object', nullable: true, properties: { id: uuid, name: nullableString } },
      transitionId: nullableUuid, actionKind: nullableString, actingRole: nullableString,
      actor: { type: 'object', nullable: true, properties: { id: uuid, name: nullableString } }, comment: nullableString, createdAt: dateTime,
    },
  },
};
