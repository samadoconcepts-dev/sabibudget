import { router, json, error, ai, requireAuth, db, invites, isInviteError } from '@appdeploy/sdk';

type Transaction = {
  name: string;
  type: 'income' | 'expense';
  category: string;
  amount: number;
  date: string;
};

type AnalyticsPayload = {
  currency?: string;
  budget?: number;
  payday?: string;
  incomePlan?: number;
  categoryBudgets?: Record<string, number>;
  goals?: Array<{ name?: string; target?: number; saved?: number }>;
  bills?: Array<{ name?: string; amount?: number; dueDate?: string; frequency?: string }>;
  transactions?: Transaction[];
};

function buildSummary(payload: AnalyticsPayload, transactions: Transaction[]) {
  const currency = 'NGN';
  const income = transactions
    .filter((item) => item.type === 'income')
    .reduce((sum, item) => sum + item.amount, 0);
  const expenses = transactions
    .filter((item) => item.type === 'expense')
    .reduce((sum, item) => sum + item.amount, 0);
  const categoryTotals = new Map<string, number>();

  for (const item of transactions) {
    if (item.type !== 'expense') continue;
    const category = item.category || 'Other';
    categoryTotals.set(category, (categoryTotals.get(category) || 0) + item.amount);
  }

  const topCategories = Array.from(categoryTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([category, amount]) => ({ category, amount }));

  const budget = Number(payload.budget || 0);
  const budgetUsed = budget > 0 ? (expenses / budget) * 100 : null;
  const net = income - expenses;
  const lines = [
    'Your recorded money summary',
    'Transactions analysed: ' + transactions.length,
    'Recorded income: ' + currency + ' ' + income.toLocaleString(),
    'Recorded expenses: ' + currency + ' ' + expenses.toLocaleString(),
    'Net recorded cash flow: ' + currency + ' ' + net.toLocaleString(),
  ];

  if (topCategories.length) {
    lines.push(
      'Largest spending categories: ' +
      topCategories.map((item) => item.category + ' (' + currency + ' ' + item.amount.toLocaleString() + ')').join(', ')
    );
  } else {
    lines.push('No expense categories are recorded yet.');
  }

  if (budgetUsed !== null) {
    lines.push(
      'Budget usage: ' + budgetUsed.toFixed(1) + '% of ' + currency + ' ' + budget.toLocaleString() +
      (budgetUsed > 100 ? ' (over budget).' : '.')
    );
    lines.push(
      budgetUsed >= 100
        ? 'Consider pausing optional spending and reviewing upcoming bills.'
        : 'You have ' + currency + ' ' + Math.max(0, budget - expenses).toLocaleString() + ' of this budget remaining.'
    );
  } else {
    lines.push('Set a monthly spending limit to include a budget progress review.');
  }

  return {
    currency,
    transactionCount: transactions.length,
    income,
    expenses,
    net,
    budget,
    budgetUsed,
    topCategories,
    summary: lines.join('\n'),
  };
}

type PocketBudgetCloudData = {
  transactions: unknown[];
  goals: unknown[];
  bills: unknown[];
  currency: string;
  budget: number;
  categoryBudgets: Record<string, number>;
  payday: string;
  incomePlan: number;
  updatedAt: string;
};

const CLOUD_TABLE = 'pocketbudget_user_data';

function validateCloudData(value: unknown): PocketBudgetCloudData | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  const transactions = Array.isArray(data.transactions) ? data.transactions : [];
  const goals = Array.isArray(data.goals) ? data.goals : [];
  const bills = Array.isArray(data.bills) ? data.bills : [];
  if (transactions.length > 5000 || goals.length > 500 || bills.length > 500) return null;
  const currency = 'NGN';
  const budget = Number(data.budget ?? 250000);
  const incomePlan = Number(data.incomePlan ?? 0);
  const rawCategoryBudgets = data.categoryBudgets && typeof data.categoryBudgets === 'object' && !Array.isArray(data.categoryBudgets) ? data.categoryBudgets as Record<string, unknown> : {};
  const categoryBudgets: Record<string, number> = {};
  for (const [key, rawAmount] of Object.entries(rawCategoryBudgets).slice(0, 100)) {
    const name = String(key).trim().slice(0, 40);
    const amount = Number(rawAmount);
    if (!name || !Number.isFinite(amount) || amount < 0 || amount > 1000000000) return null;
    categoryBudgets[name] = amount;
  }
  if (!Number.isFinite(budget) || budget < 0 || !Number.isFinite(incomePlan) || incomePlan < 0) return null;
  const clean = {
    transactions: transactions.slice(0, 5000),
    goals: goals.slice(0, 500),
    bills: bills.slice(0, 500),
    currency,
    budget,
    categoryBudgets,
    payday: String(data.payday || '25').slice(0, 2),
    incomePlan,
    updatedAt: new Date().toISOString(),
  };
  if (JSON.stringify(clean).length > 220000) return null;
  return clean;
}

export const handler = router({
  'GET /api/migration/export': [requireAuth(), async ({ user }) => {
    const ownerId = user!.userId;
    const [personal] = await db.get<{ data: PocketBudgetCloudData }>(CLOUD_TABLE, [ownerId], { consistent: true });
    const workspacePage = await db.list<any>('pb_workspaces', { limit: 100 });
    const workspaces = workspacePage.items.filter((workspace: any) =>
      workspace.ownerId === ownerId ||
      (Array.isArray(workspace.members) && workspace.members.some((member: any) => member.userId === ownerId))
    );
    const teamExpenses: any[] = [];
    let expensesComplete = true;
    for (const workspace of workspaces) {
      const page = await db.list<any>('pb_team_expenses', { filter: { workspaceId: workspace.id }, limit: 100 });
      teamExpenses.push(...page.items);
      if (page.nextToken) expensesComplete = false;
    }
    return json({
      format: 'sabibudget-migration',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      sourceAppId: 'pocketbudget-b0pulv',
      sourceAccount: { userId: ownerId, email: user!.email || null },
      personalData: personal?.data || null,
      workspaces,
      teamExpenses,
      completeness: { workspaceListComplete: !workspacePage.nextToken, teamExpensesComplete: expensesComplete },
      notice: 'This export contains only records associated with the signed-in source account. It does not transfer login credentials or delete source data.'
    });
  }],

  'GET /api/data': [requireAuth(), async ({ user }) => {
    const ownerId = user!.userId;
    const [record] = await db.get<{ data: PocketBudgetCloudData }>(CLOUD_TABLE, [ownerId], { consistent: true });
    return json({ data: record?.data || null });
  }],
  'PUT /api/data': [requireAuth(), async ({ user, body }) => {
    const clean = validateCloudData(body);
    if (!clean) return error('The data is invalid or exceeds the safe storage limit. Export a CSV backup and reduce the amount of stored data.', 400);
    const ownerId = user!.userId;
    const [existing] = await db.get<{ data: PocketBudgetCloudData }>(CLOUD_TABLE, [ownerId], { consistent: true });
    try {
      if (existing) {
        const [updated] = await db.tx.update(CLOUD_TABLE, [{
          id: ownerId,
          record: { data: clean },
          if: { data: existing.data }
        }], { patch: true });
        if (!updated) return error('Your cloud data changed in another session. Reload before saving again.', 409);
      } else {
        const [created] = await db.tx.add(CLOUD_TABLE, [{ id: ownerId, data: clean }]);
        if (!created) return error('Your cloud data was created in another session. Reload before saving again.', 409);
      }

    const [verified] = await db.get<{ data: PocketBudgetCloudData }>(CLOUD_TABLE, [ownerId], { consistent: true });
    if (!verified?.data || verified.data.updatedAt !== clean.updatedAt) {
      console.error('PocketBudget cloud verification mismatch', {
        ownerId,
        recordFound: Boolean(verified),
        dataFound: Boolean(verified?.data),
        expectedUpdatedAt: clean.updatedAt,
        actualUpdatedAt: verified?.data?.updatedAt || null
      });
      return error('Your cloud data was submitted but could not be verified. Please retry.', 503);
    }
    return json({ ok: true, verified: true, updatedAt: clean.updatedAt, counts: { transactions: clean.transactions.length, goals: clean.goals.length, bills: clean.bills.length } });
    } catch (err) {
      console.error('PocketBudget cloud database save failed', err);
      return error('Cloud storage could not confirm this save. Your device backup is still available; please retry.', 503);
    }
  }],
  'GET /api/team/workspaces': [requireAuth(), async ({ user }) => {
    const result = await db.list<any>('pb_workspaces', { limit: 100 });
    const mine = result.items.filter(w => Array.isArray(w.members) && w.members.some((m: any) => m.userId === user!.userId));
    return json({ workspaces: mine.map(w => ({ id: w.id, name: w.name, kind: w.kind, seats: w.seats, createdAt: w.createdAt })) });
  }],
  'POST /api/team/workspaces': [requireAuth(), async ({ user, body }) => {
    const p = (body || {}) as { name?: string; kind?: string };
    const name = String(p.name || '').trim().slice(0, 60);
    const kind = p.kind === 'business' ? 'business' : 'family';
    if (name.length < 2) return error('Enter a workspace name with at least 2 characters.', 400);
    const ownerId = user!.userId;
    const current = await db.list('pb_workspaces', { filter: { ownerId }, limit: 50 });
    if (current.items.length >= 5) return error('You can create up to 5 workspaces for now.', 400);
    const id = 'ws_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
    const record = { id, ownerId, name, kind, seats: 10, budgets: [], createdAt: new Date().toISOString(), members: [{ userId: ownerId, role: 'owner', joinedAt: new Date().toISOString() }], invites: [] as Array<{ code: string; role: string; createdAt: string; used: boolean }> };
    const [created] = await db.tx.add('pb_workspaces', [record]);
    if (created !== id) return error('Could not create workspace. Please try again.', 503);
    return json({ workspace: { id: created, name, kind, seats: 10, role: 'owner', members: record.members } }, 201);
  }],
  'GET /api/team/workspaces/:id': [requireAuth(), async ({ user, params }) => {
    const [workspace] = await db.get<any>('pb_workspaces', [params.id], { consistent: true });
    if (!workspace || !Array.isArray(workspace.members) || !workspace.members.some((m: any) => m.userId === user!.userId)) return error('Workspace not found or you do not have access.', 404);
    const expenses = await db.list<any>('pb_team_expenses', { filter: { workspaceId: params.id }, limit: 100 });
    const member = workspace.members.find((m: any) => m.userId === user!.userId);
    return json({ workspace: { id: params.id, name: workspace.name, kind: workspace.kind, seats: workspace.seats, members: workspace.members, role: member.role, budgets: Array.isArray(workspace.budgets) ? workspace.budgets : [] }, expenses: expenses.items });
  }],
  'POST /api/team/workspaces/:id/invites': [requireAuth(), async ({ user, params, body }) => {
    const [workspace] = await db.get<any>('pb_workspaces', [params.id], { consistent: true });
    if (!workspace || workspace.ownerId !== user!.userId) return error('Only the workspace owner can invite members.', 403);
    const now = Date.now();
    const activeInvites = (Array.isArray(workspace.invites) ? workspace.invites : []).filter((invite: any) =>
      !invite.used && Date.now() - Date.parse(invite.createdAt || '') < 7 * 24 * 60 * 60 * 1000
    );
    if (workspace.members.length + activeInvites.length >= 10) return error('This workspace has reached its 10-seat limit.', 400);
    const p = (body || {}) as { role?: string };
    const role = ['accountant', 'manager', 'member', 'admin'].includes(String(p.role)) ? String(p.role) : 'member';
    try {
      const created = await invites.create({
        resourceType: 'sabibudget_workspace',
        authMode: 'required',
        actor: user!,
        expiresInSec: 7 * 24 * 60 * 60,
        context: { workspaceId: params.id, role }
      });
      const expectedInvites = Array.isArray(workspace.invites) ? workspace.invites : [];
      const nextInvites = [...expectedInvites, {
        code: created.code, role, createdAt: new Date(now).toISOString(), used: false
      }];
      const [saved] = await db.tx.update('pb_workspaces', [{
        id: params.id,
        record: { invites: nextInvites },
        if: { invites: expectedInvites }
      }], { patch: true });
      if (!saved) return error('Workspace invitations changed in another session. Reload and try again.', 409);
      return json({ code: created.code, role, message: 'Share this secure invitation code within 7 days.' }, 201);
    } catch (err) {
      if (isInviteError(err)) return error('Could not create a secure invitation. Please try again.', 400);
      throw err;
    }
  }],
  'POST /api/team/join': [requireAuth(), async ({ user, body }) => {
    const p = (body || {}) as { code?: string };
    const code = String(p.code || '').trim().toUpperCase();
    if (!code || code.length > 128) return error('Enter a valid invitation code.', 400);
    try {
      const joined = await invites.join({ code, actor: user! });
      const workspaceId = String(joined.context?.workspaceId || '');
      const role = String(joined.context?.role || 'member');
      if (!workspaceId || !['accountant', 'manager', 'member', 'admin'].includes(role)) return error('This invitation is not valid for a SabiBudget workspace.', 400);
      const [workspace] = await db.get<any>('pb_workspaces', [workspaceId], { consistent: true });
      if (!workspace || !Array.isArray(workspace.members)) return error('Workspace not found.', 404);
      if (workspace.members.some((m: any) => m.userId === user!.userId)) return error('You are already a member of this workspace.', 409);
      if (workspace.members.length >= 10) return error('This workspace is full.', 400);
      const expectedMembers = workspace.members;
      const expectedInvites = Array.isArray(workspace.invites) ? workspace.invites : [];
      const invite = expectedInvites.find((item: any) => item.code === code && !item.used);
      if (!invite) return error('This invitation is no longer active.', 409);
      const nextMembers = [...expectedMembers, { userId: user!.userId, role, joinedAt: new Date().toISOString() }];
      const nextInvites = expectedInvites.map((item: any) => item.code === code ? { ...item, used: true } : item);
      const [saved] = await db.tx.update('pb_workspaces', [{
        id: workspaceId,
        record: { members: nextMembers, invites: nextInvites },
        if: { members: expectedMembers, invites: expectedInvites }
      }], { patch: true });
      if (!saved) return error('Could not join workspace. Please request a new invitation.', 503);
      return json({ workspace: { id: workspaceId, name: workspace.name, kind: workspace.kind, seats: workspace.seats, role } });
    } catch (err) {
      if (isInviteError(err) && err.code !== 'invite_not_found') return error('This invitation is expired, revoked or already used.', 400);
      if (!isInviteError(err)) throw err;
    }
    // Compatibility path for one-time codes issued before managed invitations were enabled.
    const results = await db.list<any>('pb_workspaces', { limit: 100 });
    const workspace = results.items.find(w => Array.isArray(w.invites) && w.invites.some((i: any) => i.code === code && !i.used));
    if (!workspace) return error('That invitation code is invalid or has already been used.', 404);
    if (workspace.members.some((m: any) => m.userId === user!.userId)) return error('You are already a member of this workspace.', 409);
    if (workspace.members.length >= 10) return error('This workspace is full.', 400);
    const invite = workspace.invites.find((i: any) => i.code === code);
    if (Date.now() - Date.parse(invite.createdAt || '') > 7 * 24 * 60 * 60 * 1000) return error('This legacy invitation has expired. Ask the owner for a new code.', 400);
    const expectedMembers = workspace.members;
    const expectedInvites = workspace.invites.map((item: any) => ({ ...item }));
    const nextMembers = [...expectedMembers, { userId: user!.userId, role: invite.role, joinedAt: new Date().toISOString() }];
    const nextInvites = expectedInvites.map((item: any) => item.code === code ? { ...item, used: true } : item);
    const [saved] = await db.tx.update('pb_workspaces', [{
      id: workspace.id,
      record: { members: nextMembers, invites: nextInvites },
      if: { members: expectedMembers, invites: workspace.invites }
    }], { patch: true });
    if (!saved) return error('Could not join workspace. Please retry.', 503);
    return json({ workspace: { id: workspace.id, name: workspace.name, kind: workspace.kind, seats: workspace.seats, role: invite.role } });
  }],
  'POST /api/team/workspaces/:id/expenses': [requireAuth(), async ({ user, params, body }) => {
    const [workspace] = await db.get<any>('pb_workspaces', [params.id], { consistent: true });
    const member = workspace?.members?.find((m: any) => m.userId === user!.userId);
    if (!member) return error('You do not have access to this workspace.', 403);
    const p = (body || {}) as { description?: string; amount?: number; category?: string };
    const amount = Number(p.amount);
    const description = String(p.description || '').trim().slice(0, 100);
    if (!description || !Number.isFinite(amount) || amount <= 0 || amount > 1000000000) return error('Enter a description and a valid expense amount.', 400);
    const id = 'ex_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
    const expense = { id, workspaceId: params.id, submittedBy: user!.userId, submitterRole: member.role, description, amount, category: String(p.category || 'Other').slice(0, 40), status: 'pending', createdAt: new Date().toISOString() };
    const [saved] = await db.tx.add('pb_team_expenses', [expense]);
    if (saved !== id) return error('Could not submit expense.', 503);
    return json({ expense: { ...expense, id: saved } }, 201);
  }],
  'POST /api/team/workspaces/:id/expenses/:expenseId/decision': [requireAuth(), async ({ user, params, body }) => {
    const [workspace] = await db.get<any>('pb_workspaces', [params.id], { consistent: true });
    const member = workspace?.members?.find((m: any) => m.userId === user!.userId);
    if (!member || member.role !== 'accountant') return error('Only the Accountant role can review expenses.', 403);
    const [expense] = await db.get<any>('pb_team_expenses', [params.expenseId], { consistent: true });
    if (!expense || expense.workspaceId !== params.id || expense.status !== 'pending') return error('This expense is unavailable or has already been reviewed.', 404);
    const p = (body || {}) as { decision?: string };
    const decision = p.decision === 'approved' ? 'approved' : p.decision === 'rejected' ? 'rejected' : '';
    if (!decision) return error('Choose approve or reject.', 400);
    expense.status = decision;
    expense.reviewedBy = user!.userId;
    expense.reviewedAt = new Date().toISOString();
    const [saved] = await db.tx.update('pb_team_expenses', [{
      id: params.expenseId,
      record: { status: decision, reviewedBy: user!.userId, reviewedAt: expense.reviewedAt },
      if: { status: 'pending' }
    }], { patch: true });
    if (!saved) return error('This expense was reviewed in another session. Refresh the workspace before continuing.', 409);
    return json({ expense: { ...expense, status: decision } });
  }],
  'POST /api/team/workspaces/:id/members/:memberId/role': [requireAuth(), async ({ user, params, body }) => {
    const [workspace] = await db.get<any>('pb_workspaces', [params.id], { consistent: true });
    if (!workspace || workspace.ownerId !== user!.userId) return error('Only the workspace owner can change member roles.', 403);
    const role = String(((body || {}) as { role?: string }).role || '');
    if (!['admin', 'accountant', 'manager', 'member'].includes(role)) return error('Choose a valid workspace role.', 400);
    const member = workspace.members.find((m: any) => m.userId === params.memberId);
    if (!member || member.userId === workspace.ownerId) return error('The workspace owner role cannot be changed.', 400);
    const expectedMembers = workspace.members.map((item: any) => ({ ...item }));
    member.role = role;
    member.roleUpdatedAt = new Date().toISOString();
    const [saved] = await db.tx.update('pb_workspaces', [{ id: params.id, record: { members: workspace.members }, if: { members: expectedMembers } }], { patch: true });
    if (!saved) return error('Could not update this member role.', 503);
    return json({ ok: true, member: { userId: member.userId, role: member.role } });
  }],
  'POST /api/team/workspaces/:id/members/:memberId/remove': [requireAuth(), async ({ user, params }) => {
    const [workspace] = await db.get<any>('pb_workspaces', [params.id], { consistent: true });
    if (!workspace || workspace.ownerId !== user!.userId) return error('Only the workspace owner can remove members.', 403);
    if (params.memberId === workspace.ownerId) return error('The workspace owner cannot be removed.', 400);
    const expectedMembers = workspace.members.map((item: any) => ({ ...item }));
    const before = workspace.members.length;
    workspace.members = workspace.members.filter((m: any) => m.userId !== params.memberId);
    if (workspace.members.length === before) return error('Member not found.', 404);
    const [saved] = await db.tx.update('pb_workspaces', [{ id: params.id, record: { members: workspace.members }, if: { members: expectedMembers } }], { patch: true });
    if (!saved) return error('Could not remove this member.', 503);
    return json({ ok: true, members: workspace.members });
  }],
  'POST /api/team/workspaces/:id/budgets': [requireAuth(), async ({ user, params, body }) => {
    const [workspace] = await db.get<any>('pb_workspaces', [params.id], { consistent: true });
    const member = workspace?.members?.find((m: any) => m.userId === user!.userId);
    if (!member || !['owner', 'admin', 'accountant'].includes(member.role)) return error('Only the owner, admin or accountant can manage shared budgets.', 403);
    const p = (body || {}) as { category?: string; amount?: number; month?: string };
    const category = String(p.category || '').trim().slice(0, 40);
    const amount = Number(p.amount);
    const month = String(p.month || '');
    if (!category || !Number.isFinite(amount) || amount <= 0 || amount > 1000000000 || !/^\d{4}-\d{2}$/.test(month)) return error('Enter a category, valid monthly amount and month.', 400);
    const expectedBudgets = Array.isArray(workspace.budgets) ? workspace.budgets : [];
    const budgets = expectedBudgets.map((item: any) => ({ ...item }));
    const existing = budgets.find((b: any) => b.category.toLowerCase() === category.toLowerCase() && b.month === month);
    if (existing) { existing.amount = amount; existing.updatedAt = new Date().toISOString(); }
    else budgets.push({ id: 'bd_' + Date.now().toString(36), category, amount, month, createdBy: user!.userId, createdAt: new Date().toISOString() });
    const [saved] = await db.tx.update('pb_workspaces', [{
      id: params.id,
      record: { budgets },
      if: { budgets: workspace.budgets }
    }], { patch: true });
    if (!saved) return error('Shared budgets changed in another session. Refresh the workspace and try again.', 409);
    return json({ ok: true, budgets });
  }],
  'DELETE /api/team/workspaces/:id/budgets/:budgetId': [requireAuth(), async ({ user, params }) => {
    const [workspace] = await db.get<any>('pb_workspaces', [params.id], { consistent: true });
    const member = workspace?.members?.find((m: any) => m.userId === user!.userId);
    if (!member || !['owner', 'admin', 'accountant'].includes(member.role)) return error('You cannot remove shared budgets.', 403);
    const expectedBudgets = Array.isArray(workspace.budgets) ? workspace.budgets : [];
    const budgets = expectedBudgets.filter((b: any) => b.id !== params.budgetId);
    if (budgets.length === expectedBudgets.length) return error('Shared budget not found.', 404);
    const [saved] = await db.tx.update('pb_workspaces', [{
      id: params.id,
      record: { budgets },
      if: { budgets: workspace.budgets }
    }], { patch: true });
    if (!saved) return error('Shared budgets changed in another session. Refresh the workspace and try again.', 409);
    return json({ ok: true, budgets });
  }],
  'GET /api/_healthcheck': [async () => json({ message: 'Success' })],
  'POST /api/coach': [requireAuth(), async ({ body }) => {
    const p = (body || {}) as { question?: string; currency?: string; budget?: number; payday?: string; incomePlan?: number; transactions?: Transaction[]; goals?: unknown[]; bills?: unknown[] };
    const question = String(p.question || '').trim().slice(0, 1000);
    if (!question) return error('Enter a question first.', 400);
    const tx = Array.isArray(p.transactions) ? p.transactions.slice(0, 100) : [];
    const summary = buildSummary({ currency: p.currency, budget: p.budget }, tx);
    try {
      const result = await ai.generate({
        system: [
          'You are SabiBudget Financial Coach, a professional, clear and supportive personal finance educator.',
          'Use only the supplied records and computed figures. Never invent income, expenses, cash balances, purchases, bill dates, savings progress or facts about the user.',
          'Clearly distinguish recorded facts, estimates and missing information.',
          'Answer the exact question first, then explain the key figures and give practical next steps.',
          'Use plain text only. Do not use Markdown headings, asterisks, hash marks, bullet symbols, tables or code fences.',
          'Use short paragraphs with clear labels followed by a colon. Write complete sentences and finish every thought.',
          'Format money using the Naira symbol and a grouped amount, for example ₦165,000.',
          'Never truncate a sentence. If records are insufficient, state what is missing and do not guess.',
          'Think carefully before answering. Cross-check the purchase against recorded cash flow, recent spending pace, upcoming bills, savings goals, budget and payday context. Identify uncertainty and avoid treating budget remaining as cash available.',
          'Give a thorough but readable decision analysis of about 250 to 400 words. Explain assumptions and show calculations where useful. Do not give investment, credit, tax or legal advice.'
        ].join(' '),
        prompt: 'User question: ' + question + '\n\nComputed financial facts:\n' + summary.summary + '\n\nPayday day: ' + String(p.payday || 'not set') + '\nExpected income manually entered: ' + Number(p.incomePlan || 0) + '\nSavings goals: ' + JSON.stringify((p.goals || []).slice(0, 30)) + '\nBills: ' + JSON.stringify((p.bills || []).slice(0, 30)) + '\nRecent records: ' + JSON.stringify(tx) + '\n\nWrite a complete, decision-focused answer. State whether the purchase appears affordable based on the records, explain the reasoning, account for listed bills, and mention missing information. Do not treat monthly budget remaining as cash in the bank.',
        maxTokens: 1800, temperature: 0.15, thinkingMode: 'DEEP'
      });
      const answer = typeof result?.text === 'string' ? result.text.trim() : '';
      if (!answer) return json({ ok: true, source: 'calculated', answer: summary.summary, warning: 'The AI did not return a response, so this is a calculated summary.' });
      return json({ ok: true, source: 'ai', answer });
    } catch (err) {
      console.error('PocketBudget coach AI call failed', err);
      return json({ ok: false, answer: 'SabiBudget AI is temporarily unavailable. Please try again.' }, 503);
    }
  }],
  'POST /api/analytics': [
    requireAuth(),
    async ({ body }) => {
      const payload = (body || {}) as AnalyticsPayload;
      if (!Array.isArray(payload.transactions) || payload.transactions.length === 0) {
        return error('Add or import transactions before requesting insights.', 400);
      }
      if (payload.transactions.length > 500) {
        return error('Please analyse up to 500 recent transactions at a time.', 400);
      }

      const transactions = payload.transactions
        .filter((item) => item && typeof item === 'object')
        .map((item) => ({
          name: String(item.name || 'Unnamed transaction').slice(0, 80),
          type: item.type === 'income' ? 'income' as const : 'expense' as const,
          category: String(item.category || 'Other').slice(0, 40),
          amount: Number(item.amount),
          date: String(item.date || '').slice(0, 30),
        }))
        .filter((item) => Number.isFinite(item.amount) && item.amount > 0);

      if (!transactions.length) {
        return error('No valid transaction amounts were found. Check your records and try again.', 400);
      }

      const summary = buildSummary(payload, transactions);
      const monthTotals = new Map<string, { income: number; expenses: number; count: number }>();
      const categoryTotals = new Map<string, number>();
      const merchantTotals = new Map<string, { amount: number; count: number }>();
      for (const item of transactions) {
        const date = new Date(item.date);
        if (!Number.isNaN(date.getTime())) {
          const key = date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
          const month = monthTotals.get(key) || { income: 0, expenses: 0, count: 0 };
          if (item.type === 'income') month.income += item.amount;
          else month.expenses += item.amount;
          month.count += 1;
          monthTotals.set(key, month);
        }
        if (item.type === 'expense') {
          categoryTotals.set(item.category, (categoryTotals.get(item.category) || 0) + item.amount);
          const merchantKey = item.name.trim().toLowerCase();
          const merchant = merchantTotals.get(merchantKey) || { amount: 0, count: 0 };
          merchant.amount += item.amount;
          merchant.count += 1;
          merchantTotals.set(merchantKey, merchant);
        }
      }
      const monthlyTrend = Array.from(monthTotals.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-6).map(([month, totals]) => ({ month, ...totals, net: totals.income - totals.expenses }));
      const categoryBreakdown = Array.from(categoryTotals.entries()).sort((a, b) => b[1] - a[1]).map(([category, amount]) => ({ category, amount, sharePercent: summary.expenses > 0 ? Number((amount / summary.expenses * 100).toFixed(1)) : 0 }));
      const repeatMerchants = Array.from(merchantTotals.entries()).filter(([, value]) => value.count > 1).sort((a, b) => b[1].amount - a[1].amount).slice(0, 8).map(([name, value]) => ({ name, ...value }));
      const largestExpenses = transactions.filter(item => item.type === 'expense').sort((a, b) => b.amount - a.amount).slice(0, 8);
      const goalSummary = (Array.isArray(payload.goals) ? payload.goals : []).slice(0, 30).map(goal => ({ name: String(goal.name || 'Savings goal').slice(0, 60), target: Number(goal.target || 0), saved: Number(goal.saved || 0), progressPercent: Number(goal.target) > 0 ? Number((Number(goal.saved || 0) / Number(goal.target) * 100).toFixed(1)) : null }));
      const billSummary = (Array.isArray(payload.bills) ? payload.bills : []).slice(0, 30).map(bill => ({ name: String(bill.name || 'Bill').slice(0, 60), amount: Number(bill.amount || 0), dueDate: String(bill.dueDate || '').slice(0, 20), frequency: String(bill.frequency || 'unspecified') }));
      const categoryBudgetSummary = Object.entries(payload.categoryBudgets || {}).slice(0, 20).map(([category, limit]) => ({ category, monthlyLimit: Number(limit), recordedSpend: categoryTotals.get(category) || 0 }));
      const analysisContext = {
        sampleCoverage: { transactionsAnalysed: transactions.length, oldestDate: transactions.map(t => t.date).filter(Boolean).sort()[0] || null, newestDate: transactions.map(t => t.date).filter(Boolean).sort().slice(-1)[0] || null },
        monthlyTrend,
        categoryBreakdown,
        repeatMerchants,
        largestExpenses,
        goals: goalSummary,
        upcomingBillsEnteredByUser: billSummary,
        categoryBudgets: categoryBudgetSummary,
        paydayDay: payload.payday || null,
        expectedIncomeManuallyEntered: Number(payload.incomePlan || 0),
        globalMonthlyBudget: Number(payload.budget || 0),
        totalSummary: summary
      };
      try {
        const result = await ai.generate({
          system: [
            'You are SabiBudget AI, a careful personal finance coach.',
            'Analyse all supplied records and the computed multi-period context. Think deeply and reason step by step internally before writing the answer; do not expose hidden chain-of-thought.',
            'Never invent transactions, balances, trends, dates, recurring payments, bill status, or bank connections. Treat repeated merchant names as possible recurring spending, not confirmed subscriptions.',
            'Compare months only when enough dated records exist. Explain sample size and date coverage. Identify concentration, repeat merchants, unusually large entries relative to this dataset, and any changes in spending pace that the numbers support.',
            'Assess global and category budgets, goals, entered bills, manually entered income and payday context. Do not assume a bill is paid or a goal contribution happened unless the records say so.',
            'Write a complete, detailed professional review using these labels on separate lines: Overall financial picture:, Spending patterns and trends:, Category and merchant insights:, Budget and upcoming commitments:, Savings progress:, Risks and blind spots:, Recommended next steps:.',
            'Use plain text only. Do not output Markdown syntax, hash marks, asterisks, bullet characters, code fences or tables.',
            'Under each label, write complete natural sentences. Do not leave headings empty.',
            'Mention when the sample is too small to infer a long-term trend. Distinguish monthly budget remaining from actual cash available.',
            'Use the Naira symbol followed by grouped amounts, such as ₦35,000. Never leave an amount or sentence incomplete.',
            'Finish with a complete concluding sentence. Keep advice supportive, specific and actionable.',
            'Do not give investment, credit, tax, or legal advice.',
          ].join(' '),
          prompt:
            'Prepare a deep, evidence-led personal finance review for the account holder. Currency: NGN.\nUse the supplied computed context first, then verify key observations against the transaction records. Do not claim the list is complete beyond its stated sample coverage.\n\nDETAILED ANALYSIS CONTEXT:\n' + JSON.stringify(analysisContext) + '\n\nTRANSACTION RECORDS:\n' + JSON.stringify(transactions) + '\n\nFor each recommendation, connect it to a specific recorded figure or clearly label it as a general suggestion. Prioritise the three most useful actions. Mention when a comparison cannot be made reliably. Finish with one concise next-month focus.',
          maxTokens: 2600,
          temperature: 0.12,
          thinkingMode: 'DEEP',
        });

        const insight = typeof result?.text === 'string' ? result.text.trim() : '';
        if (!insight) {
          return json({
            ok: true,
            source: 'calculated',
            insight: summary.summary,
            summary,
            warning: 'AI returned an empty response. This is a calculated summary.',
          });
        }

        return json({ ok: true, source: 'ai', insight, summary });
      } catch (err) {
        console.error('PocketBudget analytics AI call failed', err);
        return json({
          ok: true,
          source: 'calculated',
          insight: summary.summary,
          summary,
          warning: 'AI is temporarily unavailable. This review is calculated from your recorded transactions.',
        });
      }
    },
  ],
});
