import { execFileSync } from 'node:child_process';
import { isExternalAuthor, orgMembership, postSlackMessage, sanitizeForSlack } from '../../community-triage/.github/workflows/scripts/utils.mts';
import {
  buildCardMarker, parseCardMarkers, wantedReactions, issueWantedReactions,
  reactionPlan, ISSUE_MANAGED_EMOJI, setReaction,
} from '../../community-triage/.github/workflows/scripts/card-status.mts';

const channel = process.env.COMMUNITY_SLACK_CHANNEL;
if (!/^C[A-Z0-9]+$/.test(channel ?? '')) throw new Error('Missing Community Bot channel');
const team = 'dataviz';
const repo = 'grafana/dataviz';
const token = process.env.SLACK_BOT_TOKEN;
const item = process.env.ITEM;

function api(path, ...args) {
  return JSON.parse(execFileSync('gh', ['api', `repos/${repo}/${path}`, ...args], {
    encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  }));
}

function list(path) {
  return api(path + (path.includes('?') ? '&' : '?') + 'per_page=100', '--paginate', '--slurp').flat();
}

function external(issue) {
  if (issue.user.type !== 'User' || !isExternalAuthor(issue.author_association)) return false;
  const membership = orgMembership(issue.user.login, 'grafana');
  if (membership === 'unknown') throw new Error('Cannot verify contributor membership');
  return membership === 'not-member';
}

function kind(issue) {
  if (issue.pull_request) return issue.draft ? 'Draft PR' : 'PR';
  return issue.type?.name === 'Enhancement' || issue.labels.some(({ name }) =>
    ['enhancement', 'type/feature-request'].includes(name)) ? 'Feature request' : 'Issue';
}

function line(issue) {
  const path = issue.pull_request ? 'pull' : 'issues';
  const title = sanitizeForSlack(issue.title.replaceAll(/[\r\n]/g, ' ').slice(0, 180));
  return `<https://github.com/${repo}/${path}/${issue.number}|#${issue.number}> ${title} · ${issue.user.login}`;
}

async function post(text) {
  const result = await postSlackMessage(token, { channel, text, unfurl_links: false, unfurl_media: false });
  if (!result.ok || !result.ts) throw new Error('Community Bot could not post to Slack');
  return result.ts;
}

async function digest() {
  const groups = new Map();
  for (const issue of list('issues?state=open&sort=updated')) {
    if (!issue.pull_request && !external(issue)) continue;
    const label = kind(issue);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(line(issue));
  }
  for (const [label, lines] of groups) {
    for (let i = 0; i < lines.length; i += 10) {
      await post(`*DataViz weekly · ${label} · ${lines.length} open*\n${lines.slice(i, i + 10).join('\n')}`);
    }
  }
}

async function reconcile(number, since = null) {
  const issue = api(`issues/${number}`);
  const pr = issue.pull_request ? api(`pulls/${number}`) : null;
  if (pr) issue.draft = pr.draft;
  const comments = list(`issues/${number}/comments`).map(c => ({ author: c.user.login, body: c.body }));
  let card = parseCardMarkers(comments, ['github-actions[bot]']).find(ref => ref.team === team);
  if (!card) {
    if (issue.state !== 'open' && (!pr || !since || issue.created_at < since)) return;
    const welcome = external(issue);
    if (!pr && !welcome) return;
    const ts = await post(`*DataViz · ${kind(issue)}*\n${line(issue)}`);
    card = { team, ts };
    const message = welcome
      ? `Thanks for opening this ${pr ? 'pull request' : 'issue'}! The DataViz team has been notified.`
      : 'The DataViz team has been notified.';
    api(`issues/${number}/comments`, '-f', `body=${message}\n\n${buildCardMarker([card])}`);
  }

  const assignees = issue.assignees.length;
  const wanted = pr ? wantedReactions({
    state: pr.merged ? 'MERGED' : pr.state.toUpperCase(),
    assignees,
    reviews: list(`pulls/${number}/reviews`).map(review => ({
      login: review.user.login, state: review.state,
      eligible: ['MEMBER', 'OWNER', 'COLLABORATOR'].includes(review.author_association),
    })),
  }) : issueWantedReactions({ state: issue.state, stateReason: issue.state_reason, assignees });
  const plan = reactionPlan(wanted, pr ? undefined : ISSUE_MANAGED_EMOJI);
  for (const op of ['add', 'remove']) {
    for (const name of plan[op]) {
      if (await setReaction(token, op, { channel, ts: card.ts }, name) === 'failed') {
        throw new Error(`Could not ${op} reaction ${name}`);
      }
    }
  }
}

// GitHub's issues endpoint includes PRs. Use the start of the previous
// successful scan so changes during a run and delayed schedules are covered.
async function scan() {
  const { workflow_runs: runs } = api('actions/workflows/community-bot.yml/runs?event=schedule&status=success&per_page=1');
  const since = runs[0]?.created_at ?? new Date(Date.now() - 2 * 3600_000).toISOString();
  const failures = [];
  for (const issue of list(`issues?state=all&since=${encodeURIComponent(since)}`)) {
    try {
      await reconcile(issue.number, since);
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length) throw new AggregateError(failures, 'Community Bot scan failed');
}

if (!token || !process.env.ORG_MEMBERS_TOKEN) throw new Error('Missing Community Bot credentials');
if (/^[1-9]\d*$/.test(item)) await reconcile(item);
else if (process.env.SCHEDULE) {
  await scan();
  if (process.env.SCHEDULE === '12 13 * * 1') await digest();
} else throw new Error('Expected a positive issue or PR number');
