import type { AuditRule, RuleResult } from '../types.js';

function validateRule(rule: Partial<AuditRule>): asserts rule is AuditRule {
  const errors: string[] = [];
  if (!rule.id || typeof rule.id !== 'string') errors.push('Rule must have a string "id"');
  if (!rule.name || typeof rule.name !== 'string') errors.push('Rule must have a string "name"');
  if (!rule.description || typeof rule.description !== 'string') errors.push('Rule must have a string "description"');
  if (!rule.category || typeof rule.category !== 'string') errors.push('Rule must have a string "category"');
  if (typeof rule.weight !== 'number' || rule.weight < 0 || rule.weight > 100) errors.push('Rule weight must be 0–100');
  if (typeof rule.run !== 'function') errors.push('Rule must have a "run" function');
  if (errors.length > 0) throw new Error(`Invalid rule:\n - ${errors.join('\n - ')}`);
}

export function defineRule(rule: AuditRule): AuditRule {
  validateRule(rule);
  return rule;
}

export function pass(ruleId: string, message: string, details?: Record<string, unknown>): RuleResult {
  return { ruleId, status: 'pass', message, score: 100, ...(details && { details }) };
}

export function warn(ruleId: string, message: string, details?: Record<string, unknown>): RuleResult {
  return { ruleId, status: 'warn', message, score: 50, ...(details && { details }) };
}

export function fail(ruleId: string, message: string, details?: Record<string, unknown>): RuleResult {
  return { ruleId, status: 'fail', message, score: 0, ...(details && { details }) };
}
