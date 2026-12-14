import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { functionCall } from '../../src/core/db/procedures.js';
import { cancellationRuleSchema } from '../../src/modules/common/integrations/engine/core/mapping/field-mapper.js';
import { sapTemplates } from '../../src/modules/common/integrations/engine/providers/sap-odata/sap-odata.templates.js';
import { onbaseTemplates } from '../../src/modules/common/integrations/engine/providers/onbase/onbase.templates.js';
import { HttpError } from '../../src/core/http/http-error.js';
import { invoiceDetailsBody, createInvoiceSchema } from '../../src/modules/common/invoices/invoices.schemas.js';
import {
  toApplicationTeam, toFieldAccessEntry, toFieldAccessRule, toHistoryEntry, toOption, toSaveJson, toTransition, toTransitionResult, toProcess, toAppMember,
} from '../../src/modules/common/workflow/workflow.dal.js';
import { toAuditDto, toFieldAccessDto, toHistoryDto, toPagedDto, toTransitionDto } from '../../src/modules/common/workflow/workflow.mapper.js';
import type { WorkflowOption } from '../../src/modules/common/workflow/workflow.models.js';
import {
  assigneeBody, fieldAccessCreateBody, fieldAccessListQuery, legacyStatusBody, memberCreateBody, memberListQuery, processActiveBody, transitionBody, transitionCreateBody, transitionListQuery, transitionUpdateBody,
} from '../../src/modules/common/workflow/workflow.schemas.js';
import { GP_SAVE_FIELDS, camelToSnake, gpColumn, gpKey, parseFieldErrors, toGpFields } from '../../src/modules/common/invoices/invoices.gp-fields.js';
import { SJO_SAVE_FIELDS, toSjoFieldColumns } from '../../src/modules/common/invoices/invoices.sjo-fields.js';
import { ROSPBU_SAVE_FIELDS, toRospbuFieldColumns } from '../../src/modules/common/invoices/invoices.rospbu-fields.js';
import { invoiceDetailsSchema } from '../../src/modules/common/invoices/invoices.service.js';
import { pickPreviousTeamOption, toEnginePayload } from '../../src/modules/common/workflow/workflow.service.js';

const ID = '6f1c2d3e-4a5b-4c6d-8e7f-0123456789ab';
const ID2 = '0b8c1d2e-3f40-4a5b-9c6d-7e8f90123456';

describe('Workflow: function calls', () => {
  it('every workflow function name passes the procedure whitelist, with named arguments', () => {
    for (const name of [
      'usp_workflow_settings_get', 'usp_application_team_list', 'usp_application_team_save', 'usp_application_process_list',
      'usp_application_process_save', 'usp_workflow_role_list', 'usp_workflow_role_save', 'usp_workflow_state_list',
      'usp_workflow_state_save', 'usp_workflow_transition_list', 'usp_workflow_transition_save', 'usp_field_access_rule_list',
      'usp_field_access_rule_save', 'usp_workflow_config_set_active', 'usp_workflow_config_audit_list', 'usp_workflow_options_get',
      'usp_invoice_transition', 'usp_field_access_get', 'usp_invoice_status_history_list', 'usp_invoice_assignee_set',
    ]) {
      assert.equal(functionCall(name, { p_app: 'GP' }, 'latam_v3').sql, `SELECT * FROM latam_v3.${name}(p_app => $1)`);
    }
  });
});

describe('Workflow: save body -> udt_*_input json', () => {
  it('snake-cases the keys and drops undefined ones (a left-out key keeps its stored value); null is sent', () => {
    const json = JSON.parse(toSaveJson({ id: ID, actorRoleId: ID2, fromStateId: null, guardCodes: ['HAS_PO'], notes: undefined, setFlags: { someFlag: true } }));
    assert.deepEqual(json, { id: ID, actor_role_id: ID2, from_state_id: null, guard_codes: ['HAS_PO'], set_flags: { someFlag: true } });
    assert.ok(!('notes' in json));
  });
});

describe('Workflow: row -> camelCase', () => {
  it('maps a team link, an option and a transition outcome', () => {
    assert.deepEqual(
      toApplicationTeam({ id: ID, team_id: ID2, team_code: 'RC', team_name: 'Reception Team', team_type: 'WORK', sort_order: 3, is_active: true }),
      { id: ID, teamId: ID2, teamCode: 'RC', teamName: 'Reception Team', teamType: 'WORK', sortOrder: 3, isActive: true },
    );
    assert.deepEqual(
      toOption({
        transition_id: ID, action_kind: 'APPROVE', acting_role_code: 'BU_APPROVER', to_status: 'Approved by BU', to_status_name: 'Approved by BU',
        to_stage: null, next_team_id: ID2, next_team_name: 'Processing Team', guard_codes: null, requires_assignee_role_code: 'CODING_USER', is_current: false,
      }),
      {
        transitionId: ID, actionKind: 'APPROVE', actingRole: 'BU_APPROVER', toStatus: 'Approved by BU', toStatusName: 'Approved by BU',
        toStage: null, nextTeamId: ID2, nextTeamName: 'Processing Team', guardCodes: [], requiresAssigneeRole: 'CODING_USER', isCurrent: false,
      },
    );
    const result = toTransitionResult({
      invoice_id: ID, invoice_code: 'INV-GP-9001', status: 'Processed', stage: 'Processing', team_id: ID2, assigned_user_id: null, row_version: 4, history_id: ID2,
    });
    assert.equal(result.workflowStage, 'Processing');
    assert.deepEqual(toTransitionDto(result), {
      id: 'INV-GP-9001', status: 'Processed', workflowStage: 'Processing', teamId: ID2, assignedUserId: null, rowVersion: 4, historyId: ID2,
    });
  });

  it('maps a transition list row (null arrays become empty) and a field-access rule', () => {
    const t = toTransition({
      id: ID, actor_role_id: ID2, actor_role_code: 'PROCESSING', from_state_id: null, from_status: null, process_id: null, process_name: null, path: null,
      country_id: null, owner_team_id: null, owner_team_name: null, action_kind: 'STATUS_CHANGE', to_state_id: ID2, to_status: 'Pending', to_stage_id: null,
      to_stage: null, guard_codes: null, next_owner_team_id: null, next_owner_team_name: null, requires_assignee_role_id: null, clears_assignee_role_ids: null,
      set_flags: null, sort_order: 10, source_ref: 'GP-BRD 5.4.7 r9', notes: null, is_active: true, reopens_closed: null,
    });
    assert.equal(t.reopensClosed, false);
    assert.deepEqual(t.guardCodes, []);
    assert.deepEqual(t.clearsAssigneeRoleIds, []);
    assert.equal(t.sourceRef, 'GP-BRD 5.4.7 r9');
    assert.deepEqual(
      toFieldAccessRule({
        id: ID, screen: 'invoice_details', field_key: 'amount', role_id: null, role_code: null, state_id: ID2, status_code: 'Pending', access: 'REQUIRED',
        condition: { process: ['JDE'] }, source: 'page_logic', source_note: 'GP-R0001', is_provisional: true, source_ref: null, is_active: true,
      }),
      {
        id: ID, screen: 'invoice_details', fieldKey: 'amount', roleId: null, roleCode: null, stateId: ID2, statusCode: 'Pending', access: 'REQUIRED',
        condition: { process: ['JDE'] }, source: 'page_logic', sourceNote: 'GP-R0001', isProvisional: true, sourceRef: null, isActive: true,
      },
    );
    // an older row without the new columns still maps (NULL condition, not provisional)
    const old = toFieldAccessRule({ id: ID, screen: 'x', field_key: 'f', role_id: null, role_code: null, state_id: null, status_code: null, access: 'HIDDEN', condition: null, source: null, source_note: null, is_provisional: null, source_ref: null, is_active: true });
    assert.equal(old.condition, null);
    assert.equal(old.isProvisional, false);
  });

  it('field access response: isDefault is mapped; Admin passes everything (EDITABLE, admin true), others get the database result', () => {
    const rows = [toFieldAccessEntry({ field_key: 'amount', access: 'REQUIRED', is_default: false }), toFieldAccessEntry({ field_key: 'cost_center', access: 'READ_ONLY', is_default: true })];
    assert.deepEqual(toFieldAccessDto('invoice_details', rows), { screen: 'invoice_details', admin: false, fields: rows });
    assert.deepEqual(toFieldAccessDto('invoice_details', rows, true), {
      screen: 'invoice_details', admin: true,
      fields: [{ fieldKey: 'amount', access: 'EDITABLE', isDefault: false }, { fieldKey: 'cost_center', access: 'EDITABLE', isDefault: false }],
    });
  });

  it('GP default HIDDEN rows pass through (isDefault true); Admin still sees every listed field EDITABLE', () => {
    const rows = [
      toFieldAccessEntry({ field_key: 'amount', access: 'READ_ONLY', is_default: false }),
      toFieldAccessEntry({ field_key: 'filenet_id', access: 'HIDDEN', is_default: true }),
      toFieldAccessEntry({ field_key: 'cbs_observation', access: 'HIDDEN', is_default: false }),
    ];
    const user = toFieldAccessDto('invoice_details', rows);
    assert.equal(user.fields.length, 3);
    assert.deepEqual(user.fields[1], { fieldKey: 'filenet_id', access: 'HIDDEN', isDefault: true });
    assert.deepEqual(user.fields.map((f) => f.access), ['READ_ONLY', 'HIDDEN', 'HIDDEN']);
    const admin = toFieldAccessDto('invoice_details', rows, true);
    assert.deepEqual(admin.fields.map((f) => f.access), ['EDITABLE', 'EDITABLE', 'EDITABLE']);
    assert.ok(admin.fields.every((f) => f.isDefault === false));
  });

  it('field access rule bodies: REQUIRED, a loose condition and the new filters are accepted; a bad access is refused', () => {
    const ok = fieldAccessCreateBody.parse({ screen: 'invoice_details', fieldKey: 'amount', access: 'REQUIRED', condition: { status: ['Rejected'], fieldEmpty: ['po_number'] }, source: 'admin', isProvisional: false });
    assert.deepEqual(ok.condition, { status: ['Rejected'], fieldEmpty: ['po_number'] });
    assert.equal(fieldAccessCreateBody.parse({ screen: 's', fieldKey: 'f', access: 'HIDDEN', condition: null }).condition, null);
    assert.throws(() => fieldAccessCreateBody.parse({ screen: 's', fieldKey: 'f', access: 'WRITE' }));
    assert.throws(() => fieldAccessCreateBody.parse({ screen: 's', fieldKey: 'f', access: 'HIDDEN', condition: 'x' }));
    const q = fieldAccessListQuery.parse({ source: 'page_logic', isProvisional: 'true' });
    assert.equal(q.isProvisional, true);
    assert.deepEqual(JSON.parse(toSaveJson({ source: q.source, isProvisional: q.isProvisional })), { source: 'page_logic', is_provisional: true });
  });

  it('history: ids become { id, name } objects, dates ISO; audit and paging wrappers', () => {
    const h = toHistoryEntry({
      id: ID, from_status: 'Pending', to_status: 'Processed', from_stage: null, to_stage: null, from_team_id: ID, from_team_name: 'A', to_team_id: null, to_team_name: null,
      transition_id: null, action_kind: 'STATUS_CHANGE', acting_role: 'PROCESSING', actor_user_id: ID2, actor_name: 'Ana', comment: 'ok', created_at: new Date('2026-12-11T10:00:00Z'),
    });
    assert.deepEqual(h.fromTeam, { id: ID, name: 'A' });
    assert.equal(h.toTeam, null);
    assert.equal(toHistoryDto(h).createdAt, '2026-12-11T10:00:00.000Z');
    const audit = toAuditDto({ id: ID, tableName: 'workflow_roles', rowId: ID2, action: 'U', oldRow: null, newRow: { a: 1 }, actorUserId: null, actorName: null, createdAt: new Date('2026-12-11T10:00:00Z') });
    assert.equal(audit.createdAt, '2026-12-11T10:00:00.000Z');
    assert.deepEqual(toPagedDto({ items: [1, 2], totalItems: 2, totalPages: 1, page: 1, limit: 50 }, (n) => n * 2), { data: [2, 4], totalItems: 2, totalPages: 1, page: 1, limit: 50 });
  });
});

describe('Workflow: transition request', () => {
  it('needs exactly one of transitionId / toStatus and a version', () => {
    assert.ok(transitionBody.safeParse({ transitionId: ID, expectedVersion: 3 }).success);
    assert.ok(transitionBody.safeParse({ toStatus: 'Pending', expectedVersion: 1 }).success);
    assert.ok(!transitionBody.safeParse({ expectedVersion: 3 }).success);
    assert.ok(!transitionBody.safeParse({ transitionId: ID, toStatus: 'Pending', expectedVersion: 3 }).success);
    assert.ok(!transitionBody.safeParse({ transitionId: ID }).success);
    assert.ok(!transitionBody.safeParse({ transitionId: ID, expectedVersion: 0 }).success);
  });

  it('rejects unknown payload keys, including anything that tries to name the actor or the status', () => {
    for (const extra of [{ userId: ID }, { actorId: ID }, { status: 'Paid' }, { team_id: ID }, { coding_complete: true }]) {
      assert.ok(!transitionBody.safeParse({ transitionId: ID, expectedVersion: 1, payload: extra }).success, JSON.stringify(extra));
    }
    // a top-level actor field is simply ignored by the schema (stripped), never read
    const parsed = transitionBody.parse({ transitionId: ID, expectedVersion: 1, userId: ID2 });
    assert.ok(!('userId' in parsed));
  });

  it('translates the payload to the engine keys with an allow-list', () => {
    const payload = transitionBody.parse({
      toStatus: 'Pending Coding', expectedVersion: 2,
      payload: { comment: 'ready', codingComplete: true, numeroDocumento: 'A-1', assignees: { CODING_USER: ID } },
    }).payload;
    assert.deepEqual(toEnginePayload(payload), { comment: 'ready', coding_complete: true, numero_documento: 'A-1', assignees: { CODING_USER: ID } });
    assert.deepEqual(toEnginePayload({}), {});
  });

  it('assignee role codes in the payload must look like codes, values must be user ids', () => {
    assert.ok(!transitionBody.safeParse({ transitionId: ID, expectedVersion: 1, payload: { assignees: { CODING_USER: 'not-a-uuid' } } }).success);
    assert.ok(!transitionBody.safeParse({ transitionId: ID, expectedVersion: 1, payload: { assignees: { 'x; drop': ID } } }).success);
    assert.ok(assigneeBody.safeParse({ userId: null }).success);
    assert.ok(!assigneeBody.safeParse({}).success);
  });

  it('legacy PATCH body: version optional, status up to 60 characters', () => {
    assert.ok(legacyStatusBody.safeParse({ status: 'Pending Financial Order Creation and more text' }).success);
    assert.ok(!legacyStatusBody.safeParse({ status: 'x'.repeat(61) }).success);
    assert.deepEqual(legacyStatusBody.parse({ status: 'Pending' }), { status: 'Pending' });
  });
});

describe('Workflow: previous-team shim picks the user\'s option, never a rule', () => {
  const option = (over: Partial<WorkflowOption>): WorkflowOption => ({
    transitionId: ID, actionKind: 'STATUS_CHANGE', actingRole: 'X', toStatus: 'Pending', toStatusName: 'Pending', toStage: null,
    nextTeamId: null, nextTeamName: null, guardCodes: [], requiresAssigneeRole: null, isCurrent: false, ...over,
  });

  it('returns the single PREVIOUS_TEAM option', () => {
    const picked = pickPreviousTeamOption([option({}), option({ transitionId: ID2, actionKind: 'PREVIOUS_TEAM', nextTeamName: 'Processing Team' })]);
    assert.equal(picked.transitionId, ID2);
  });

  it('400 when there is none (or only the current status), 400 when several', () => {
    for (const options of [[], [option({ actionKind: 'PREVIOUS_TEAM', isCurrent: true })], [option({ actionKind: 'PREVIOUS_TEAM' }), option({ actionKind: 'PREVIOUS_TEAM', transitionId: ID2 })]]) {
      assert.throws(() => pickPreviousTeamOption(options), (e) => e instanceof HttpError && e.status === 400);
    }
  });
});

describe('Workflow: admin request shapes', () => {
  it('a new transition needs a role, an action and a target; an update may send any subset but not nothing', () => {
    assert.ok(transitionCreateBody.safeParse({ actorRoleId: ID, actionKind: 'APPROVE', toStateId: ID2, guardCodes: ['HAS_PO'], fromStateId: null }).success);
    assert.ok(!transitionCreateBody.safeParse({ actorRoleId: ID, actionKind: 'DELETE_ALL', toStateId: ID2 }).success);
    assert.ok(!transitionCreateBody.safeParse({ actorRoleId: ID }).success);
    assert.ok(transitionUpdateBody.safeParse({ notes: 'x' }).success);
    assert.ok(!transitionUpdateBody.safeParse({}).success);
  });

  it('list query: paging defaults and booleans from the query string', () => {
    const q = transitionListQuery.parse({ includeInactive: 'true', actorRoleId: ID });
    assert.equal(q.includeInactive, true);
    assert.equal(q.page, 1);
    assert.equal(q.limit, 50);
    assert.ok(!transitionListQuery.safeParse({ limit: '500' }).success);
  });
});

describe('Invoices: write paths that used to bypass the engine', () => {
  it('create ignores a client status (the engine governs every later move)', () => {
    const parsed = createInvoiceSchema.parse({ vendorName: 'ACME', cuit: '30-50001234-9', amount: 10, status: 'Payed' });
    assert.equal(parsed.status, null, 'no status is sent: the database starts the invoice in the initial state');
  });

  it('create ignores assignedUserId (the assignee is set only through the checked assignees route)', () => {
    const parsed = createInvoiceSchema.parse({ vendorName: 'ACME', cuit: '30-50001234-9', amount: 10, assignedUserId: ID });
    assert.equal(parsed.assignedUserId, null);
  });

  it('process rows carry isActive from is_active', () => {
    assert.deepEqual(toProcess({ id: ID, code: 'JDE', name: 'JDE', is_active: false }), { id: ID, code: 'JDE', name: 'JDE', isActive: false });
  });

  it('members: list query limits the page to 1-100, create body normalises the e-mail', () => {
    assert.ok(memberListQuery.safeParse({ limit: '100', roleCode: 'INDEXING' }).success);
    assert.ok(!memberListQuery.safeParse({ limit: '101' }).success);
    assert.ok(!memberListQuery.safeParse({ teamId: 'x' }).success);
    assert.equal(memberCreateBody.parse({ name: 'A', email: 'A@Example.TEST', team: 'Indexing' }).email, 'a@example.test');
    assert.ok(!memberCreateBody.safeParse({ name: 'A', email: 'bad', team: 'T' }).success);
    assert.deepEqual(toAppMember({ id: ID, user_id: null, name: 'A', email: 'a@x.test', alias: null, team_id: ID2, team: 'T', role_codes: null, role_names: ['Indexing'], created_at: '2026-12-11T10:00:00.000Z' as never, total_items: 1, total_pages: 1, page: 1, page_size: 20 }).roleCodes, []);
  });

  it('integration cancellation: no Pending default; empty onlyWhenStatusIn = the starting status (decided by the database)', () => {
    assert.deepEqual(cancellationRuleSchema.parse({ field: 'X', operator: 'notEmpty' }).onlyWhenStatusIn, []);
    for (const t of [...sapTemplates, ...onbaseTemplates]) {
      assert.equal(JSON.stringify(t).includes('Pending'), false, 'no template names Pending');
      assert.equal((t.profile as { defaultStatus?: string }).defaultStatus, undefined);
    }
  });

  it('transition save carries reopensClosed as reopens_closed; the closed-status rules stay in the database', () => {
    assert.ok(transitionUpdateBody.safeParse({ reopensClosed: true }).success);
    assert.ok(!transitionUpdateBody.safeParse({ reopensClosed: 'yes' }).success);
    assert.equal((JSON.parse(toSaveJson({ id: ID, reopensClosed: true })) as Record<string, unknown>).reopens_closed, true);
  });

  it('process activate body needs a boolean isActive', () => {
    assert.ok(processActiveBody.safeParse({ isActive: false }).success);
    assert.ok(!processActiveBody.safeParse({}).success);
    assert.ok(!processActiveBody.safeParse({ isActive: 'no' }).success);
  });

  it('details "Save" refuses assignedUserId with a message naming the assignees route; other fields still pass', () => {
    const r = invoiceDetailsBody.safeParse({ claimNumber: 5, assignedUserId: ID });
    assert.ok(!r.success);
    assert.match(r.error.issues[0].message, /assignees/);
    assert.ok(!invoiceDetailsBody.safeParse({ assignedUserId: null }).success);
    assert.ok(invoiceDetailsBody.safeParse({ claimNumber: 5 }).success);
  });
});

describe('GP details save: patch body -> usp_invoice_update_fields', () => {
  it('maps every body key to a snake_case column and back (digits keep their spelling)', () => {
    assert.equal(GP_SAVE_FIELDS.length, 46); // 45 columns + cuit
    assert.equal(gpColumn('invoice1a2aCancel'), 'invoice_1a_2a_cancel');
    assert.equal(gpColumn('x1Number'), 'x1_number');
    assert.equal(gpColumn('nroDeO6'), 'nro_de_o6');
    assert.equal(gpColumn('firstInvoiceNumberCancel'), 'first_invoice_number_cancel');
    for (const key of GP_SAVE_FIELDS) assert.equal(gpKey(gpColumn(key)), key, key);
  });

  it('GP body: only the keys sent go to the function; null clears; unknown, status and assignedUserId are 400', () => {
    const schema = invoiceDetailsSchema('gpp');
    const body = schema.parse({ amount: 120.5, cuit: '30-99999901-7', observation: null, hasPo: true, expectedVersion: 3 });
    assert.deepEqual(toGpFields(body as Record<string, unknown>), { amount: 120.5, cuit: '30-99999901-7', observation: null, has_po: true });
    assert.deepEqual(toGpFields(schema.parse({}) as Record<string, unknown>), {});
    assert.throws(() => schema.parse({ nope: 1 }));
    assert.throws(() => schema.parse({ status: 'Pending' }), /transitions/);
    assert.throws(() => schema.parse({ assignedUserId: ID }), /assignees/);
    assert.throws(() => schema.parse({ amount: { a: 1 } }));
    assert.throws(() => schema.parse({ expectedVersion: 0 }));
  });

  it('ROSPBU body: 62 whitelisted camelCase keys -> snake columns; only keys sent; the old body keys / unknown / status / assignedUserId are 400', () => {
    const schema = invoiceDetailsSchema('rospbu');
    assert.equal(ROSPBU_SAVE_FIELDS.length, 62);
    const body = schema.parse({ cuit: '30-1', containsVat: true, exemptAmount: 5.5, retencion: null, codingUserId: ID, urgent: false, expectedVersion: 2 });
    assert.deepEqual(toRospbuFieldColumns(body as Record<string, unknown>), {
      cuit: '30-1', contains_vat: true, exempt_amount: 5.5, retencion: null, coding_user_id: ID, urgent: false,
    });
    assert.deepEqual(toRospbuFieldColumns(schema.parse({}) as Record<string, unknown>), {});
    for (const key of ROSPBU_SAVE_FIELDS) assert.equal(gpKey(gpColumn(key)), key, key);
    assert.deepEqual(toRospbuFieldColumns({ ofNumber: 7, ofApprover1Id: ID, ofApprover10Id: null, paymentTerm: 30, benefAlternativo: 'Si' }), {
      of_number: 7, of_approver_1_id: ID, of_approver_10_id: null, payment_term: 30, benef_alternativo: 'Si',
    });
    assert.throws(() => schema.parse({ nope: 1 }));
    assert.throws(() => schema.parse({ originCityId: ID }));
    assert.throws(() => schema.parse({ claimNumber: 1 }));
    assert.throws(() => schema.parse({ status: 'Pending' }), /transitions/);
    assert.throws(() => schema.parse({ assignedUserId: ID }), /assignees/);
    assert.throws(() => schema.parse({ exemptAmount: { a: 1 } }));
    assert.throws(() => schema.parse({ expectedVersion: 0 }));
  });

  it('SJO body: 25 whitelisted camelCase keys -> snake columns; only keys sent; unknown / status / assignedUserId / old sjoFields are 400', () => {
    const schema = invoiceDetailsSchema('sjo');
    assert.equal(SJO_SAVE_FIELDS.length, 25);
    const body = schema.parse({ amount: 10, buUserId: ID, rejectionCategory: null, flowTurnDown: true, idFiscal: '30-1', expectedVersion: 2 });
    assert.deepEqual(toSjoFieldColumns(body as Record<string, unknown>), {
      amount: 10, bu_user_id: ID, rejection_category: null, flow_turn_down: true, id_fiscal: '30-1',
    });
    assert.deepEqual(toSjoFieldColumns(schema.parse({}) as Record<string, unknown>), {});
    // every key is the camelCase of its column (the catalog uiFieldId) and survives the error-key round trip
    for (const key of SJO_SAVE_FIELDS) assert.equal(gpKey(camelToSnake(key)), key, key);
    assert.throws(() => schema.parse({ nope: 1 }));
    assert.throws(() => schema.parse({ status: 'Pending' }), /transitions/);
    assert.throws(() => schema.parse({ assignedUserId: ID }), /assignees/);
    assert.throws(() => schema.parse({ sjoFields: { countryId: ID } }));
    assert.throws(() => schema.parse({ claimNumber: 1 }));
    assert.throws(() => schema.parse({ amount: { a: 1 } }));
    assert.throws(() => schema.parse({ expectedVersion: 0 }));
  });

  it('SJO DETAIL fieldErrors -> camelCase keys', () => {
    assert.deepEqual(
      parseFieldErrors('{"fieldErrors":{"bu_user_id":"User does not exist or is not active","of_number":"Read-only for you on this invoice"}}'),
      { buUserId: 'User does not exist or is not active', ofNumber: 'Read-only for you on this invoice' },
    );
  });

  it('DETAIL fieldErrors -> camelCase keys; anything else is null', () => {
    assert.deepEqual(
      parseFieldErrors('{"fieldErrors":{"amount":"Cannot be negative","invoice_1a_2a_cancel":"Read-only for you on this invoice","cae_number":"Required"}}'),
      { amount: 'Cannot be negative', invoice1a2aCancel: 'Read-only for you on this invoice', caeNumber: 'Required' },
    );
    assert.equal(parseFieldErrors(undefined), null);
    assert.equal(parseFieldErrors('not json'), null);
    assert.equal(parseFieldErrors('{"other":1}'), null);
  });

  it('the function name passes the procedure whitelist with named arguments', () => {
    assert.equal(
      functionCall('usp_gpp_invoice_update_fields', { p_invoice_code: 'X', p_fields: '{}', p_updated_by: ID, p_expected_version: null }, 'latam_v3').sql,
      'SELECT * FROM latam_v3.usp_gpp_invoice_update_fields(p_invoice_code => $1, p_fields => $2, p_updated_by => $3, p_expected_version => $4)',
    );
  });
});
