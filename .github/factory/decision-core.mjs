// Software Factory decision check: pure decision logic.
//
// This file has no network or file access. decision.mjs gathers the facts from
// the GitHub API and passes them here, so the rules can be tested offline with
// `node --test`. Every function fails closed: a missing or unexpected input never
// produces a confirmed result.
//
// Rules: docs/automation/POLICY.md (E1 to E9) and
// docs/automation/REPORT-ONLY-GATE.md (states and owner commands).

export const EVIDENCE_MARKER = '<!-- factory-evidence:v1 -->';
export const EVIDENCE_SCHEMA = 'factory-evidence/v1';
export const TASK_ID_PATTERN = /^\[([A-Z][A-Z0-9]*-\d{3,})\]/;
export const OWNER_COMMAND_PATTERN =
  /^\/factory\s+(approve|reject)\s+([0-9a-f]{40})\s+(\S.*)$/im;

// Values copied from the template that must be replaced before use.
const PLACEHOLDERS = new Set([
  '', 'OWNER/REPO', 'GITHUB-LOGIN', 'GITHUB-LOGIN-OR-APP', 'APP-SLUG',
  'TEAM-KEY', 'PROJECT-URL', 'PREFIX',
]);

/** Convert a policy glob to an anchored regular expression. Supports **, * and ?. */
export function globToRegex(glob) {
  let out = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      if (glob[i + 2] === '/') { out += '(?:.*/)?'; i += 2; } else { out += '.*'; i += 1; }
    } else if (c === '*') {
      out += '[^/]*';
    } else if (c === '?') {
      out += '[^/]';
    } else {
      out += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${out}$`);
}

export function matchesAny(path, globs) {
  return (globs || []).some((g) => globToRegex(g).test(path));
}

/** Check the policy has every field the Action needs and no template placeholders. */
export function validatePolicy(policy) {
  const problems = [];
  const need = (cond, msg) => { if (!cond) problems.push(msg); };
  need(policy && typeof policy === 'object', 'policy is not a mapping');
  if (problems.length) return problems;
  need(policy.schema === 1, 'schema must be 1');
  need(Number.isInteger(policy.revision) && policy.revision > 0, 'revision must be a positive integer');
  need(['report-only', 'publish'].includes(policy.mode), 'mode must be report-only or publish');
  need(!PLACEHOLDERS.has(String(policy.owner ?? '')), 'owner is not set');
  const r = policy.repository || {};
  need(!PLACEHOLDERS.has(String(r.name ?? '')), 'repository.name is not set');
  need(!PLACEHOLDERS.has(String(r.task_prefix ?? '')), 'repository.task_prefix is not set');
  need(typeof r.tasks_path === 'string' && r.tasks_path.length > 0, 'repository.tasks_path is not set');
  const id = policy.identities || {};
  for (const k of ['developer', 'reviewer', 'decision_publisher']) {
    need(!PLACEHOLDERS.has(String(id[k] ?? '')), `identities.${k} is not set`);
  }
  need(typeof id.decision_check_name === 'string' && id.decision_check_name, 'identities.decision_check_name is not set');
  need(Array.isArray(policy.required_checks) && policy.required_checks.length > 0, 'required_checks is empty');
  for (const c of policy.required_checks || []) {
    need(c && c.name && c.app, 'each required check needs name and app');
  }
  const e = policy.eligible || {};
  need(Array.isArray(e.task_risk) && e.task_risk.length, 'eligible.task_risk is empty');
  need(Array.isArray(e.change_types) && e.change_types.length, 'eligible.change_types is empty');
  need(Array.isArray(e.paths) && e.paths.length, 'eligible.paths is empty');
  need(Number.isInteger(e.max_files_changed), 'eligible.max_files_changed must be an integer');
  need(Number.isInteger(e.max_lines_changed), 'eligible.max_lines_changed must be an integer');
  need(['none', 'patch', 'minor'].includes(e.dependency_updates), 'eligible.dependency_updates must be none, patch or minor');
  need(Array.isArray(e.dependency_manifests), 'eligible.dependency_manifests must be a list');
  const rv = policy.review || {};
  need(Number.isInteger(rv.max_rounds) && rv.max_rounds > 0, 'review.max_rounds must be a positive integer');
  const h = policy.human_review || {};
  need(Number.isInteger(h.timeout_hours) && h.timeout_hours > 0, 'human_review.timeout_hours must be a positive integer');
  const esc = policy.escalate || {};
  need(Array.isArray(esc.paths), 'escalate.paths must be a list');
  need(Array.isArray(esc.deleted_test_globs), 'escalate.deleted_test_globs must be a list');
  if (policy.mode === 'publish') {
    need(String(id.reviewer).toLowerCase() !== String(id.developer).toLowerCase(),
      'publish mode needs a reviewer identity different from the developer identity');
    // The owner's commands decide human review, so no agent may hold the owner's login.
    need(!sameLogin(policy.owner, id.developer) && !sameLogin(policy.owner, id.reviewer),
      'publish mode needs an owner identity that no agent uses');
  }
  return problems;
}

export function policyVersion(revision, commitSha) {
  return `.factory/policy.yaml@r${revision}/${commitSha}`;
}

/** Find the newest valid evidence block in comments written by the reviewer identity. */
export function parseEvidenceComments(comments, reviewerLogin) {
  const records = [];
  for (const c of comments || []) {
    if (!c?.body?.includes(EVIDENCE_MARKER)) continue;
    const m = c.body.match(/```json\s*([\s\S]*?)```/);
    if (!m) continue;
    let data;
    try { data = JSON.parse(m[1]); } catch { continue; }
    records.push({
      author: c.user?.login ?? '',
      fromReviewer: sameLogin(c.user?.login, reviewerLogin),
      createdAt: c.created_at,
      data,
    });
  }
  return records;
}

/** Find the newest owner command (approve or reject) for the given head SHA. */
export function findOwnerCommand(comments, ownerLogin, headSha) {
  let found = null;
  for (const c of comments || []) {
    if (!sameLogin(c.user?.login, ownerLogin)) continue;
    const m = (c.body || '').match(OWNER_COMMAND_PATTERN);
    if (!m || m[2] !== headSha) continue;
    if (!found || c.created_at > found.createdAt) {
      found = { action: m[1].toLowerCase(), reason: (m[3] || '').trim(), createdAt: c.created_at, url: c.html_url };
    }
  }
  return found;
}

export function sameLogin(a, b) {
  return !!a && !!b && a.toLowerCase().replace(/\[bot\]$/, '') === b.toLowerCase().replace(/\[bot\]$/, '');
}

/**
 * Decide the state for one PR revision.
 *
 * facts = {
 *   policy, policyProblems, policyVersion,
 *   pr: { number, title, draft, authorLogin, headSha, headRepo, baseRepo },
 *   files: [{ filename, previous_filename, status, additions, deletions }],
 *   filesTruncated: boolean,
 *   commentsTruncated: boolean,
 *   task: { found: number, frontMatter } ,
 *   checks: [{ name, app, status, conclusion, headSha }],   // newest run per required name
 *   evidence: [...parseEvidenceComments],
 *   ownerCommand: findOwnerCommand(...) | null,
 *   now: ISO string, humanReviewSince: ISO string | null,
 * }
 *
 * Returns { state, rules, reasons }. state is one of:
 * invalid-policy, waiting, changes-requested, human-review, confirmed,
 * owner-approved, owner-rejected.
 */
export function decide(f) {
  const reasons = [];
  const rules = {};
  const fail = (rule, why) => { rules[rule] = { pass: false, detail: why }; };
  const pass = (rule, detail = '') => { rules[rule] = { pass: true, detail }; };

  if (f.policyProblems?.length) {
    return { state: 'invalid-policy', rules, reasons: f.policyProblems.map((p) => `Policy: ${p}`) };
  }
  if (f.commentsTruncated === true) {
    return {
      state: 'human-review', rules,
      reasons: ['PR comment history is incomplete; owner commands cannot be safely determined.'],
    };
  }
  const p = f.policy;
  const pr = f.pr;

  // Owner decisions bound to the current head SHA win over the automatic route.
  if (f.ownerCommand) {
    const state = f.ownerCommand.action === 'approve' ? 'owner-approved' : 'owner-rejected';
    return { state, rules, reasons: [`Owner ${f.ownerCommand.action} for ${pr.headSha}: ${f.ownerCommand.reason || 'no reason given'}`] };
  }

  // E1 and E2: the task file on the base branch is the source for risk and change type.
  const idMatch = (pr.title || '').match(TASK_ID_PATTERN);
  const taskId = idMatch ? idMatch[1] : null;
  if (!taskId) fail('E1', 'PR title has no [<PREFIX>-<NNN>] task ID');
  else if (!taskId.startsWith(`${p.repository.task_prefix}-`)) fail('E1', `task ID ${taskId} does not use prefix ${p.repository.task_prefix}`);
  else if (f.task?.found !== 1) fail('E1', `expected one task file for ${taskId} on the base branch, found ${f.task?.found ?? 0}`);
  else if (String(f.task.frontMatter?.id) !== taskId) fail('E1', `task file id is ${f.task.frontMatter?.id}, expected ${taskId}`);
  else if (!p.eligible.task_risk.includes(f.task.frontMatter?.risk)) fail('E1', `task risk is ${f.task.frontMatter?.risk}`);
  else pass('E1', `${taskId}, risk ${f.task.frontMatter.risk}`);

  if (rules.E1?.pass) {
    const ct = f.task.frontMatter?.change_type;
    if (p.eligible.change_types.includes(ct)) pass('E2', ct); else fail('E2', `change type ${ct} is not eligible`);
  } else fail('E2', 'not evaluated: E1 failed');

  // E3: every path (old and new names) allowed, none escalated.
  if (f.filesTruncated) fail('E3', 'changed-file list is incomplete');
  else {
    const paths = [];
    for (const file of f.files) {
      paths.push(file.filename);
      if (file.previous_filename) paths.push(file.previous_filename);
    }
    const notAllowed = paths.filter((x) => !matchesAny(x, p.eligible.paths));
    const escalated = paths.filter((x) => matchesAny(x, p.escalate.paths));
    if (escalated.length) fail('E3', `escalation path: ${escalated.slice(0, 5).join(', ')}`);
    else if (notAllowed.length) fail('E3', `path not allowed: ${notAllowed.slice(0, 5).join(', ')}`);
    else pass('E3', `${paths.length} paths`);
  }

  // E4: size without ignored generated files.
  const counted = f.files.filter((x) => !matchesAny(x.filename, p.eligible.ignore_for_size));
  const lines = counted.reduce((n, x) => n + (x.additions || 0) + (x.deletions || 0), 0);
  if (counted.length > p.eligible.max_files_changed) fail('E4', `${counted.length} files > ${p.eligible.max_files_changed}`);
  else if (lines > p.eligible.max_lines_changed) fail('E4', `${lines} lines > ${p.eligible.max_lines_changed}`);
  else pass('E4', `${counted.length} files, ${lines} lines`);

  // E5: the Action cannot judge version sizes, so any manifest change fails closed.
  const manifests = f.files.filter((x) =>
    matchesAny(x.filename, p.eligible.dependency_manifests)
    || (x.previous_filename && matchesAny(x.previous_filename, p.eligible.dependency_manifests)));
  if (manifests.length) fail('E5', `dependency manifest changed: ${manifests.map((x) => x.filename).join(', ')}`);
  else pass('E5');

  // E6: deleted tests are machine-checked. Named triggers come from the trusted evidence (E9).
  const deletedTests = f.files.filter((x) => x.status === 'removed' && matchesAny(x.filename, p.escalate.deleted_test_globs));
  if (deletedTests.length) fail('E6', `tests deleted: ${deletedTests.map((x) => x.filename).join(', ')}`);

  // E7: ready, same repository, developer identity.
  if (pr.draft) fail('E7', 'PR is a draft');
  else if (pr.headRepo !== pr.baseRepo) fail('E7', 'PR branch is in another repository');
  else if (!sameLogin(pr.authorLogin, p.identities.developer)) fail('E7', `author ${pr.authorLogin} is not the developer identity`);
  else pass('E7');

  // Evidence for the current revision, written by the reviewer identity.
  const fromReviewer = f.evidence.filter((r) => r.fromReviewer);
  const rounds = new Set(fromReviewer.map((r) => r.data?.head_sha).filter(Boolean)).size;
  if (rounds > p.review.max_rounds) fail('E8', `${rounds} rounds > ${p.review.max_rounds}`);
  else pass('E8', `${rounds} of ${p.review.max_rounds}`);

  const current = fromReviewer.filter((r) => r.data?.head_sha === pr.headSha).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];

  // E9: provenance. The record must come from the reviewer identity, which is not the author or developer.
  if (!current) fail('E9', 'no evidence record from the reviewer identity for the current head SHA');
  else if (sameLogin(current.author, pr.authorLogin) || sameLogin(current.author, p.identities.developer)) fail('E9', 'evidence written by the PR author or developer identity');
  else pass('E9', current.author);

  // Required checks on the current head SHA from the expected app.
  const checkProblems = { pending: [], failed: [] };
  for (const req of p.required_checks) {
    const run = (f.checks || []).find((c) => c.name === req.name && c.app === req.app && c.headSha === pr.headSha);
    if (!run || run.status !== 'completed') checkProblems.pending.push(req.name);
    else if (run.conclusion !== 'success') checkProblems.failed.push(`${req.name}: ${run.conclusion}`);
  }

  // Validate the evidence content once provenance holds.
  let evidenceVerdict = null;
  if (current && rules.E9.pass) {
    const d = current.data;
    const bad = [];
    if (d.schema !== EVIDENCE_SCHEMA) bad.push('schema');
    if (d.repository !== p.repository.name) bad.push('repository');
    if (d.pr !== pr.number) bad.push('pr');
    if (d.task_id !== taskId) bad.push('task_id');
    if (d.policy_version !== f.policyVersion) bad.push(`policy_version (expected ${f.policyVersion})`);
    if (!Array.isArray(d.criteria) || d.criteria.length === 0
      || d.criteria.some((c) => !c || typeof c !== 'object' || Array.isArray(c))) bad.push('criteria');
    if (bad.length) reasons.push(`Evidence record does not match: ${bad.join(', ')}`);
    else evidenceVerdict = d.verdict;

    if (evidenceVerdict) {
      if (d.triggers_fired !== undefined && !Array.isArray(d.triggers_fired)) fail('E6', 'triggers_fired is not a list');
      else if (Array.isArray(d.triggers_fired) && d.triggers_fired.length) fail('E6', `trigger: ${d.triggers_fired.join(', ')}`);
      else if (!rules.E6) pass('E6');
    }
  }
  if (!rules.E6) fail('E6', 'named triggers not evaluated: no trusted evidence record');

  // Order of precedence: missing facts wait, clear failures go back, rule failures go to the owner.
  if (checkProblems.failed.length) {
    reasons.push(`Required check failed: ${checkProblems.failed.join('; ')}`);
    return { state: 'changes-requested', rules, reasons };
  }
  if (evidenceVerdict === 'changes_requested') {
    reasons.push('Reviewer requested changes');
    return { state: 'changes-requested', rules, reasons };
  }
  if (pr.draft) {
    reasons.push('PR is a draft');
    return { state: 'waiting', rules, reasons };
  }
  if (checkProblems.pending.length) {
    reasons.push(`Required check pending or missing on ${pr.headSha}: ${checkProblems.pending.join(', ')}`);
    return { state: 'waiting', rules, reasons };
  }
  if (!current) {
    reasons.push('Waiting for the reviewer evidence record for this head SHA');
    // A record only from the wrong identity is a provenance failure, not a wait.
    const wrongIdentity = f.evidence.some((r) => !r.fromReviewer && r.data?.head_sha === pr.headSha);
    return { state: wrongIdentity ? 'human-review' : 'waiting', rules, reasons };
  }
  if (!evidenceVerdict || evidenceVerdict === 'waiting') {
    if (!reasons.length) reasons.push('Reviewer evidence says waiting');
    return { state: evidenceVerdict ? 'waiting' : 'human-review', rules, reasons };
  }

  const failed = Object.entries(rules).filter(([, v]) => !v.pass).map(([k, v]) => `${k}: ${v.detail}`);
  if (failed.length) {
    reasons.push(...failed);
    return { state: 'human-review', rules, reasons };
  }
  const d = current.data;
  const unproven = d.criteria.filter((c) => c.result !== 'pass' || c.judgment === true || !c.evidence);
  if (evidenceVerdict !== 'confirmed' || unproven.length || d.blocking_findings !== 0) {
    reasons.push(`Reviewer verdict ${evidenceVerdict}; criteria without passing evidence: ${unproven.map((c) => c.id).join(', ') || 'none'}; blocking findings: ${d.blocking_findings}`);
    return { state: 'human-review', rules, reasons };
  }
  reasons.push('Eligible change with current evidence and passing checks');
  return { state: 'confirmed', rules, reasons };
}

/** Is a pending human review overdue? */
export function isOverdue(sinceIso, nowIso, timeoutHours) {
  if (!sinceIso) return false;
  return Date.parse(nowIso) - Date.parse(sinceIso) > timeoutHours * 3600 * 1000;
}

/**
 * Map a state to the GitHub check run fields.
 * In report-only mode every result is neutral so it can never satisfy or block a merge rule.
 * In publish mode only confirmed and owner-approved are success; waiting stays in progress,
 * because GitHub counts neutral and skipped as passing for required checks.
 */
export function toCheckRun(state, mode, overdue = false) {
  const titles = {
    'invalid-policy': 'Policy invalid: no decision',
    waiting: 'Waiting for current evidence',
    'changes-requested': 'Changes requested',
    'human-review': overdue ? 'Owner decision overdue' : 'Waiting for owner decision',
    confirmed: 'Confirmed: eligible change',
    'owner-approved': 'Owner approved this revision',
    'owner-rejected': 'Owner rejected this revision',
  };
  const title = titles[state] || 'Unknown state: no decision';
  if (mode !== 'publish') {
    return { status: 'completed', conclusion: 'neutral', title: `Report only: ${title}` };
  }
  switch (state) {
    case 'confirmed':
    case 'owner-approved':
      return { status: 'completed', conclusion: 'success', title };
    case 'waiting':
      return { status: 'in_progress', conclusion: null, title };
    case 'human-review':
      return { status: 'completed', conclusion: 'action_required', title };
    default:
      return { status: 'completed', conclusion: 'failure', title };
  }
}
