/**
 * Hand-written ambient declarations for `scheduled-audit-issue.mjs` — see
 * `scripts/check-deps-drift.d.mts` for why these are `.d.mts` files.
 */

export const MARKER: string;
export const ISSUE_TITLE: string;

export interface ParsedAudit {
  advisories: string[];
  summary: string | null;
}

export interface ExistingIssue {
  number: number;
  body: string;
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
}

export function parseAuditOutput(output: string): ParsedAudit;
export function findTracker(issues: Array<Record<string, unknown>>): ExistingIssue | null;
export function daysBetween(from: string, to: string): number;
export function buildAction(input: BuildActionInput): AuditAction;

export function applyAction(
  action: AuditAction,
  opts: { repo: string; existing: ExistingIssue | null; run?: (args: string[], input?: string) => string },
): void;
