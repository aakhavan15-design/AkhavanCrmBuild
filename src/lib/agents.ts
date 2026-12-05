import type { AppState, AIAgentLog, BusinessEvent, ID } from '../types';
import { generateId } from './utils.ts';
import { enqueueJob } from './automation.ts';

type UpdateState = (update: (draft: AppState) => void) => void;

export function triggerAgentHooks(event: BusinessEvent, state: AppState, updateState: UpdateState) {
  if (state.settings?.aiKillSwitch) return;
  const sales = event.type === 'OPPORTUNITY_CREATED';
  if (!sales && event.type !== 'PAYMENT_BOUNCED') return;
  const agent = state.agents?.find(candidate => candidate.active && candidate.type === (sales ? 'SALES' : 'COLLECTION'));
  if (!agent?.allowedTools.includes('createTask')) return;
  const accountId = event.payload?.accountId;
  executeAgentAction(agent.id, event.type, 'createTask', {
    title: sales ? `پیگیری سیستمی فرصت: ${event.payload?.title || 'فرصت جدید'}` : `هشدار وصول چک برگشتی${accountId ? ' · ' + accountId : ''}`,
    accountId, priority: sales ? 'HIGH' : 'URGENT',
    assigneeType: sales ? 'USER' : 'GROUP',
    ...(sales ? { assigneeId: state.currentUserId } : {}),
    idempotencyKey: JSON.stringify(['agent', agent.id, event.id, 'createTask']),
  }, state, updateState);
}

export function executeAgentAction(agentId: string, trigger: string, proposedTool: string, payload: Record<string, unknown> | null | undefined, state: AppState, updateState: UpdateState) {
  const agent = (state.agents || []).find(a => a.id === agentId);
  if (!agent || !agent.active || state.settings?.aiKillSwitch) return;

  if (!agent.allowedTools.includes(proposedTool)) {
    logAgentAction(agentId, trigger, proposedTool, 'REJECTED', 'ابزار درخواستی خارج از ابزارهای مجاز ایجنت است.', updateState);
    return;
  }

  if (agent.requiresHumanApproval) {
    logAgentAction(agentId, trigger, proposedTool, 'AWAITING_APPROVAL', 'نیازمند تایید ناظر انسانی.', updateState);
    return;
  }

  if (proposedTool === 'createTask' && payload && typeof payload.title === 'string' && payload.title.trim()) {
    enqueueJob('CREATE_TASK', payload, state, updateState);
    logAgentAction(agentId, trigger, proposedTool, 'QUEUED', 'وظیفه در صف اجرای داخلی ثبت شد؛ هنوز تکمیل‌شده محسوب نمی‌شود.', updateState);
    return;
  }

  // Tools without a concrete implementation must never be logged as executed.
  logAgentAction(agentId, trigger, proposedTool, 'NOT_CONFIGURED', `اجرای ابزار «${proposedTool}» در این نسخه کنندهٔ اجرایی قابل‌راستی‌آزمایی ندارد.`, updateState);
}

function logAgentAction(agentId: ID, trigger: string, actionProposed: string, status: AIAgentLog['status'], reason: string, updateState: UpdateState) {
  updateState((draft: AppState) => {
    if (!draft.agentLogs) draft.agentLogs = [];
    draft.agentLogs.push({
      id: generateId(),
      agentId,
      trigger,
      actionProposed,
      actionTaken: status === 'EXECUTED' ? actionProposed : 'NONE',
      status,
      timestamp: new Date().toISOString(),
      reason
    });
  });
}
