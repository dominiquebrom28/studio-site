/**
 * Hand-written ambient declarations for `scheduled-audit-issue.mjs` — see
 * `scripts/check-deps-drift.d.mts` for why these are `.d.mts` files.
 */

export const MARKER: string;
export const ISSUE_TITLE: string;
export const ADV_START: string;
export const ADV_END: string;

export interface ParsedAudit {
  advisories: string[];
  summary: string | null;
}

export interface ExistingIssue {
  number: number;
  body: string;
  /** Other open tracker issue numbers (ascending); the oldest is `number`. */
  duplicates?: number[];
}

export interface AuditAction {
  kind: 'create' | 'update' | 'close' | 'none';
  title?: string;
  body?: string;
  comment?: string;
}

export interface BuildActionInput {
  exitCode: number;
  output: string;
  existing: ExistingIssue | null;
  today: string;
  runUrl: string;
  stage?: 'audit' | 'install';
}

export function parseAuditOutput(output: string): ParsedAudit;
export function cleanOutput(output: string): string;
export function parseAdvisorySection(body: string): string[] | null;
export function isValidDate(s: string): boolean;
export function listOpenIssuesArgs(repo: string): string[];
export function fetchTracker(repo: string, run?: (args: string[]) => string): ExistingIssue | null;
export function findTracker(issues: Array<Record<string, unknown>>): ExistingIssue | null;
export function daysBetween(from: string, to: string): number;
export function buildAction(input: BuildActionInput): AuditAction;

export function applyAction(
  action: AuditAction,
  opts: { repo: string; existing: ExistingIssue | null; run?: (args: string[], input?: string) => string },
): void;
