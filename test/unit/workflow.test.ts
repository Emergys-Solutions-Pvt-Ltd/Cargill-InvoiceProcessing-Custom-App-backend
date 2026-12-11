import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { functionCall } from '../../src/core/db/procedures.js';
import { cancellationRuleSchema } from '../../src/modules/common/integrations/engine/core/mapping/field-mapper.js';
import { sapTemplates } from '../../src/modules/common/integrations/engine/providers/sap-odata/sap-odata.templates.js';
import { onbaseTemplates } from '../../src/modules/common/integrations/engine/providers/onbase/onbase.templates.js';
import { HttpError } from '../../src/core/http/http-error.js';
import { invoiceDetailsBody, createInvoiceSchema } from '../../src/modules/common/invoices/invoices.schemas.js';
import {
  toApplicationTeam, toFieldAccessRule, toHistoryEntry, toOption, toSaveJson, toTransition, toTransitionResult, toProcess, toAppMember,
} from '../../src/modules/common/workflow/workflow.dal.js';
import { toAuditDto, toHistoryDto, toPagedDto, toTransitionDto } from '../../src/modules/common/workflow/workflow.mapper.js';
import type { WorkflowOption } from '../../src/modules/common/workflow/workflow.models.js';
import {
  assigneeBody, legacyStatusBody, memberCreateBody, memberListQuery, processActiveBody, transitionBody, transitionCreateBody, transitionListQuery, transitionUpdateBody,
} from '../../src/modules/common/workflow/workflow.schemas.js';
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
      assert.equal(functionCall(name, { p_app: 'GP' }).sql, `SELECT * FROM app.${name}(p_app => $1)`);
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
      toFieldAccessRule({ id: ID, screen: 'invoice_details', field_key: 'amount', role_id: null, role_code: null, state_id: ID2, status_code: 'Pending', access: 'READ_ONLY', source_ref: null, is_active: true }),
      { id: ID, screen: 'invoice_details', fieldKey: 'amount', roleId: null, roleCode: null, stateId: ID2, statusCode: 'Pending', access: 'READ_ONLY', sourceRef: null, isActive: true },
    );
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
