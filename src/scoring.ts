import type { RuleResult, CategoryResult, CategoryDefinition, AuditResult } from './types.js';

const STATUS_SCORES = { pass: 100, warn: 50, fail: 0 } as const;

export function gradeFromScore(score: number): 'A' | 'B' | 'C' | 'D' | 'F' {
  if (score >= 90) return 'A';
  if (score >= 75) return 'B';
  if (score >= 60) return 'C';
  if (score >= 50) return 'D';
  return 'F';
}

export function calculateCategoryScore(results: RuleResult[]): number {
  if (results.length === 0) return 0;
  let totalScore = 0;
  let totalWeight = 0;
  for (const result of results) {
    const statusScore = STATUS_SCORES[result.status];
    const weight = result.ruleWeight ?? 1;
    totalScore += statusScore * weight;
    totalWeight += weight;
  }
  return totalWeight === 0 ? 0 : Math.round(totalScore / totalWeight);
}

export function calculateOverallScore(
  categoryResults: CategoryResult[],
  categories: CategoryDefinition[]
): number {
  if (categoryResults.length === 0) return 0;
  const weightMap = new Map(categories.map((c) => [c.id, c.weight]));
  let totalWeightedScore = 0;
  let totalWeight = 0;
  for (const result of categoryResults) {
    const weight = weightMap.get(result.categoryId) ?? 0;
    if (weight > 0) {
      totalWeightedScore += result.score * weight;
      totalWeight += weight;
    }
  }
  return totalWeight === 0 ? 0 : Math.round(totalWeightedScore / totalWeight);
}

export function buildCategoryResult(categoryId: string, ruleResults: RuleResult[]): CategoryResult {
  let passCount = 0, warnCount = 0, failCount = 0;
  for (const r of ruleResults) {
    if (r.status === 'pass') passCount++;
    else if (r.status === 'warn') warnCount++;
    else failCount++;
  }
  return { categoryId, score: calculateCategoryScore(ruleResults), passCount, warnCount, failCount, results: ruleResults };
}

export function buildAuditResult(
  url: string,
  categoryResults: CategoryResult[],
  categories: CategoryDefinition[],
  timestamp: string,
  crawledPages = 1,
  durationMs = 0
): AuditResult {
  const overallScore = calculateOverallScore(categoryResults, categories);
  return { url, overallScore, grade: gradeFromScore(overallScore), categoryResults, timestamp, crawledPages, durationMs };
}
