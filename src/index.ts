export { Auditor, createAuditor } from './auditor.js';

export type {
  AuditorOptions,
  OnCategoryStartCallback,
  OnCategoryCompleteCallback,
  OnRuleCompleteCallback,
  OnPageCompleteCallback,
} from './types.js';

export type {
  AuditResult,
  AuditContext,
  AuditRule,
  CategoryResult,
  CategoryDefinition,
  RuleResult,
  RuleStatus,
  CoreWebVitals,
  LinkInfo,
  ImageInfo,
  InvalidLinkInfo,
  SpecialLinkInfo,
  FigureInfo,
  InlineSvgInfo,
  PictureElementInfo,
  RedirectChainEntry,
} from './types.js';

export { defineRule, pass, warn, fail } from './rules/define-rule.js';
export { registerRule, getAllRules, getRulesByCategory, getRuleById, getRuleCount } from './rules/registry.js';
export { CATEGORIES, CATEGORY_MAP } from './rules/categories.js';
export { calculateCategoryScore, calculateOverallScore, buildCategoryResult, buildAuditResult, gradeFromScore } from './scoring.js';
