import type { AuditRule } from '../types.js';

const rules: Map<string, AuditRule> = new Map();

export function registerRule(rule: AuditRule): void {
  if (rules.has(rule.id)) {
    throw new Error(`Duplicate rule ID: "${rule.id}" is already registered.`);
  }
  rules.set(rule.id, rule);
}

export function getAllRules(): AuditRule[] {
  return Array.from(rules.values());
}

export function getRulesByCategory(categoryId: string): AuditRule[] {
  return Array.from(rules.values()).filter((r) => r.category === categoryId);
}

export function getRuleById(ruleId: string): AuditRule | undefined {
  return rules.get(ruleId);
}

export function getRuleCount(): number {
  return rules.size;
}

export function clearRegistry(): void {
  rules.clear();
}
