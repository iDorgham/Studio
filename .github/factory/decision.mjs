// Software Factory decision check: GitHub API side.
//
// Runs inside the owner-controlled workflow factory-decision.yml from the base
// branch. It never checks out, installs or runs PR code. It reads the PR, the
// base-branch policy and task file, the required check runs and the PR comments
// through the REST API, calls decide() and publishes one check run per head SHA.
//
// Environment: GH_TOKEN (GitHub App installation token), GITHUB_REPOSITORY,
// GITHUB_EVENT_NAME, GITHUB_EVENT_PATH, GITHUB_STEP_SUMMARY, FACTORY_PR (optional).

import { readFileSync, writeFileSync, appendFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  decide, validatePolicy, policyVersion, parseEvidenceComments, findOwnerCommand,
  toCheckRun, isOverdue,
} from './decision-core.mjs';

const API = process.env.GITHUB_API_URL || 'https://api.github.com';
const TOKEN = process.env.GH_TOKEN;
const REPO = process.env.GITHUB_REPOSITORY;
const POLICY_PATH = '.factory/policy.yaml';

if (!TOKEN || !REPO) {
  console.error('GH_TOKEN and GITHUB_REPOSITORY are required');
  process.exit(1);
}

async function gh(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${TOKEN}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

async function paginate(path, max = 30) {
  const out = [];
  for (let page = 1; page <= max; page++) {
    const sep = path.includes('?') ? '&' : '?';
    const batch = await gh(`${path}${sep}per_page=100&page=${page}`);
    if (!batch || batch.length === 0) return { items: out, truncated: false };
    out.push(...batch);
    if (batch.length < 100) return { items: out, truncated: false };
  }
  return { items: out, truncated: true };
}

const tmp = mkdtempSync(join(tmpdir(), 'factory-'));

/** Parse YAML (or YAML front matter) with the yq binary on the runner. */
function yamlToJson(text, frontMatter = false) {
  const file = join(tmp, 'in.yaml');
  writeFileSync(file, text);
  const args = frontMatter ? ['--front-matter=extract', '-o=json', '.', file] : ['-o=json', '.', file];
  return JSON.parse(execFileSync('yq', args, { encoding: 'utf8' }));
}

async function readFileAt(path, ref) {
  const data = await gh(`/repos/${REPO}/contents/${encodeURI(path)}?ref=${encodeURIComponent(ref)}`);
  if (!data || Array.isArray(data) || data.encoding !== 'base64') return null;
  return Buffer.from(data.content, 'base64').toString('utf8');
}

async function loadPolicy(baseRef) {
  const text = await readFileAt(POLICY_PATH, baseRef);
  if (text === null) return { policy: null, problems: [`${POLICY_PATH} not found on ${baseRef}`] };
  let policy;
  try { policy = yamlToJson(text); } catch (e) { return { policy: null, problems: [`cannot parse policy: ${e.message}`] }; }
  const problems = validatePolicy(policy);
  if (policy?.repository?.name && policy.repository.name !== REPO) problems.push(`repository.name ${policy.repository.name} is not ${REPO}`);
  const commits = await gh(`/repos/${REPO}/commits?sha=${encodeURIComponent(baseRef)}&path=${encodeURIComponent(POLICY_PATH)}&per_page=1`);
  const sha = commits?.[0]?.sha;
  if (!sha) problems.push('cannot find the commit that last changed the policy');
  return { policy, problems, version: sha ? policyVersion(policy?.revision, sha) : null };
}

async function loadTask(policy, taskId, baseRef) {
  if (!taskId) return { found: 0 };
  const dir = policy.repository.tasks_path.replace(/\/+$/, '');
  const listing = await gh(`/repos/${REPO}/contents/${encodeURI(dir)}?ref=${encodeURIComponent(baseRef)}`);
  const matches = (Array.isArray(listing) ? listing : []).filter((e) => e.type === 'file' && e.name.startsWith(`${taskId}-`) && e.name.endsWith('.md'));
  if (matches.length !== 1) return { found: matches.length };
  const text = await readFileAt(matches[0].path, baseRef);
  try { return { found: 1, frontMatter: yamlToJson(text, true), path: matches[0].path }; } catch { return { found: 1, frontMatter: {} }; }
}

async function loadChecks(policy, sha) {
  const out = [];
  for (const req of policy.required_checks) {
    const res = await gh(`/repos/${REPO}/commits/${sha}/check-runs?check_name=${encodeURIComponent(req.name)}&filter=latest&per_page=100`);
    for (const run of res?.check_runs || []) {
      out.push({ name: run.name, app: run.app?.slug, status: run.status, conclusion: run.conclusion, headSha: run.head_sha, url: run.html_url });
    }
  }
  return out;
}

/** The time a human-review result was first published for this head SHA, if any. */
async function humanReviewSince(checkName, sha, appSlug) {
  const res = await gh(`/repos/${REPO}/commits/${sha}/check-runs?check_name=${encodeURIComponent(checkName)}&per_page=100`);
  const runs = (res?.check_runs || []).filter((r) => r.app?.slug === appSlug && r.conclusion === 'action_required');
  if (!runs.length) return null;
  return runs.map((r) => r.started_at).sort()[0];
}

async function evaluatePr(number) {
  const pr = await gh(`/repos/${REPO}/pulls/${number}`);
  if (!pr || pr.state !== 'open') return console.log(`PR #${number} is not open; nothing to do`);
  const baseRef = pr.base.ref;
  const headSha = pr.head.sha;
  const { policy, problems, version } = await loadPolicy(baseRef);
  const appSlug = policy?.identities?.decision_publisher;
  const checkName = policy?.identities?.decision_check_name || 'factory/decision';
  const mode = problems.length ? (policy?.mode === 'publish' ? 'publish' : 'report-only') : policy.mode;

  const facts = {
    policy, policyProblems: problems, policyVersion: version, now: new Date().toISOString(),
    pr: {
      number: pr.number, title: pr.title, draft: pr.draft, authorLogin: pr.user?.login,
      headSha, headRepo: pr.head.repo?.full_name, baseRepo: pr.base.repo.full_name,
    },
    files: [], filesTruncated: true, task: { found: 0 }, checks: [], evidence: [], ownerCommand: null,
    commentsTruncated: false,
  };

  if (!problems.length) {
    const files = await paginate(`/repos/${REPO}/pulls/${number}/files`);
    facts.files = files.items;
    facts.filesTruncated = files.truncated || pr.changed_files !== files.items.length;
    const idMatch = (pr.title || '').match(/^\[([A-Z][A-Z0-9]*-\d{3,})\]/);
    facts.task = await loadTask(policy, idMatch?.[1], baseRef);
    facts.checks = await loadChecks(policy, headSha);
    const commentHistory = await paginate(`/repos/${REPO}/issues/${number}/comments`);
    facts.commentsTruncated = commentHistory.truncated;
    const comments = commentHistory.items;
    facts.evidence = parseEvidenceComments(comments, policy.identities.reviewer);
    facts.ownerCommand = commentHistory.truncated ? null : findOwnerCommand(comments, policy.owner, headSha);
  }

  const result = decide(facts);
  let overdue = false;
  if (result.state === 'human-review' && !problems.length) {
    const since = await humanReviewSince(checkName, headSha, appSlug);
    overdue = isOverdue(since, facts.now, policy.human_review.timeout_hours);
  }
  const run = toCheckRun(result.state, mode, overdue);

  const ruleLines = Object.entries(result.rules).sort().map(([k, v]) => `| ${k} | ${v.pass ? 'pass' : 'fail'} | ${String(v.detail).replace(/\|/g, '/')} |`);
  const summary = [
    `**State:** ${result.state}  `,
    `**Mode:** ${mode}  `,
    `**Head SHA:** ${headSha}  `,
    `**Policy version:** ${version || 'unknown'}`,
    '',
    ...result.reasons.map((r) => `- ${r}`),
    '',
    ruleLines.length ? '| Rule | Result | Detail |\n|---|---|---|\n' + ruleLines.join('\n') : '',
  ].join('\n');

  const body = {
    name: checkName,
    head_sha: headSha,
    status: run.status,
    details_url: pr.html_url,
    external_id: `${number}:${headSha}`,
    output: { title: run.title, summary: summary.slice(0, 65000) },
  };
  if (run.status === 'completed') { body.conclusion = run.conclusion; body.completed_at = new Date().toISOString(); }
  await gh(`/repos/${REPO}/check-runs`, { method: 'POST', body });

  console.log(`PR #${number} ${headSha}: ${result.state} -> ${run.conclusion || run.status}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### PR #${number}\n\n${summary}\n\n`);
}

async function prNumbersForEvent() {
  if (process.env.FACTORY_PR) return [Number(process.env.FACTORY_PR)];
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  switch (process.env.GITHUB_EVENT_NAME) {
    case 'pull_request_target': return [event.pull_request.number];
    case 'issue_comment': return event.issue?.pull_request ? [event.issue.number] : [];
    case 'workflow_run': return (event.workflow_run?.pull_requests || []).map((p) => p.number);
    case 'push':
    case 'schedule': {
      const open = (await paginate(`/repos/${REPO}/pulls?state=open`)).items;
      return open.map((p) => p.number);
    }
    default: return [];
  }
}

let failures = 0;
for (const n of await prNumbersForEvent()) {
  try { await evaluatePr(n); } catch (e) { failures++; console.error(`PR #${n}: ${e.stack || e}`); }
}
// A failed run publishes nothing, so the required check stays missing and the PR stays blocked.
process.exit(failures ? 1 : 0);
