import { cn } from '@daybreak/ui';
import { CheckIcon, CloseIcon } from '../../icons';
import type { MessagePart } from '../../lib/agent-store';

type ToolPart = Extract<MessagePart, { kind: 'tool' }>;

/** [running, finished] wording for each tool the agent can call. */
const TITLES: Record<string, [string, string]> = {
  get_app_store_settings: [
    'Reading categories and age-rating answers',
    'Read categories and age-rating answers',
  ],
  propose_app_store_settings: [
    'Drafting App Store information',
    'Drafted App Store information changes',
  ],
  get_screenshots: ['Reading App Store screenshots', 'Read App Store screenshots'],
  get_screenshot_assets: [
    'Finding screenshot image files',
    'Found available screenshot image files',
  ],
  propose_screenshots: ['Drafting screenshot uploads and order', 'Drafted screenshot changes'],
  present_in_chat: ['Preparing a card', 'Presented a card'],
  get_store_funnel: ['Reading the App Store funnel', 'Read the App Store funnel'],
  audit_listing: ['Auditing the App Store listing', 'Audited the App Store listing'],
  get_keyword_ranks: ['Checking keyword ranks', 'Checked keyword ranks'],
  get_change_impact: ['Checking whether changes worked', 'Checked whether changes worked'],
  get_search_popularity: ['Checking search popularity', 'Checked search popularity'],
  search_app_store: ['Searching the App Store', 'Searched the App Store'],
  compare_listings: ['Comparing App Store listings', 'Compared App Store listings'],
  list_apps: ['Listing your apps', 'Listed your apps'],
  list_store_keys: ['Checking saved store keys', 'Checked saved store keys'],
  list_app_store_apps: ['Looking up your App Store apps', 'Looked up your App Store apps'],
  check_google_play_access: ['Checking Google Play access', 'Checked Google Play access'],
  how_to_connect_store: ['Getting setup steps', 'Got setup steps'],
  propose_new_app: ['Preparing an app for you to confirm', 'Prepared an app for you to confirm'],
  command: ['Running a read-only command', 'Ran a read-only command'],
  get_app_listing: ['Reading your App Store listing', 'Read your App Store listing'],
  propose_listing_changes: [
    'Drafting listing changes',
    'Drafted listing changes for you to review',
  ],
  get_builds: ['Checking your builds and TestFlight', 'Checked your builds and TestFlight'],
  propose_build_actions: ['Drafting build actions', 'Drafted build actions for you to review'],
  get_store_catalog: ['Reading your App Store subscriptions', 'Read your App Store subscriptions'],
  search_repo: ['Searching your code', 'Searched your code'],
  get_memory: ['Reading your notes', 'Read your notes'],
  get_subscription_trends: ['Reading subscription trends', 'Read subscription trends'],
  get_testflight_feedback: ['Reading TestFlight feedback', 'Read TestFlight feedback'],
  get_play_listing: ['Reading your Google Play listing', 'Read your Google Play listing'],
  propose_price_change: ['Drafting a price change', 'Drafted a price change to review'],
  propose_play_listing_changes: [
    'Drafting Google Play listing changes',
    'Drafted listing changes to review',
  ],
  propose_memory: ['Suggesting a note', 'Suggested a note to save'],
  get_recent_decisions: ['Reading recent decisions', 'Read recent decisions'],
  get_release_diff: ['Comparing two releases', 'Compared two releases'],
  get_rollouts: ['Reading your rollouts', 'Read your rollouts'],
  get_competitor_changes: ['Checking on competitors', 'Checked on competitors'],
  draft_rejection_reply: ['Drafting an App Review reply', 'Drafted an App Review reply'],
  propose_build_upload: ['Drafting a build upload', 'Drafted a build upload to review'],
  propose_ship_release: ['Drafting a release', 'Drafted a release to review'],
  propose_pull_request: ['Drafting a pull request', 'Drafted a pull request to review'],
  get_localizations: ['Reading your App Store languages', 'Read your App Store languages'],
  propose_localizations: ['Drafting translations', 'Drafted translations to review'],
  get_offers: ['Reading your subscription offers', 'Read your subscription offers'],
  propose_offers: ['Drafting offers', 'Drafted offers to review'],
  get_store_pages: [
    'Reading in-app events and product pages',
    'Read in-app events and product pages',
  ],
  propose_store_pages: [
    'Drafting events and product page changes',
    'Drafted events and product page changes to review',
  ],
  propose_command_setup: ['Drafting command setup', 'Drafted command setup to review'],
  propose_command_changes: ['Drafting a branch with the changes', 'Drafted a branch to review'],
  get_play_vitals: ['Reading Android vitals', 'Read Android vitals'],
  propose_rollout_change: ['Drafting a rollout change', 'Drafted a rollout change to review'],
  read_repo_file: ['Reading your code', 'Read your code'],
  list_granted_folders: ['Checking your folders', 'Checked your folders'],
  list_folder: ['Looking in a folder', 'Looked in a folder'],
  search_folders: ['Searching your folders', 'Searched your folders'],
  read_folder_file: ['Reading a file', 'Read a file'],
  list_commands: ['Checking which commands you allow', 'Checked which commands you allow'],
  run_command: ['Running a command', 'Ran a command'],
  check_crash_fix: ['Checking the drafted fix', 'Checked the drafted fix'],
  propose_github_issues: ['Drafting GitHub issues', 'Drafted GitHub issues to review'],
  propose_crash_fix: ['Drafting a fix branch', 'Drafted a fix for you to review'],
  get_play_subscriptions: [
    'Reading your Google Play subscriptions',
    'Read your Google Play subscriptions',
  ],
  read_paywall_code: ['Reading your paywall code', 'Read your paywall code'],
  propose_subscription_setup: ['Drafting a subscription plan', 'Drafted a plan for you to review'],
  get_release_readiness: ['Checking what Apple still needs', 'Checked what Apple still needs'],
  propose_release: ['Drafting the release plan', 'Drafted a release plan for you to review'],
  search_reviews: ['Searching reviews', 'Searched reviews'],
  get_review_stats: ['Summing up ratings', 'Summed up ratings'],
  get_sales_metrics: ['Reading sales and downloads', 'Read sales and downloads'],
  get_release_impact: ['Comparing release impact', 'Compared release impact'],
  list_crashes: ['Reading crashes', 'Read crashes'],
  get_crash: ['Reading the stack trace', 'Read the stack trace'],
  get_sales_history: ['Reading sales history', 'Read sales history'],
  get_subscription_metrics: ['Reading subscription metrics', 'Read subscription metrics'],
  sync_reviews: ['Fetching new reviews', 'Queued a review fetch'],
  propose_review_replies: ['Drafting review replies', 'Drafted replies for you to review'],
  get_today_brief: ['Reading today’s brief', 'Read today’s brief'],
  ask_user: ['Waiting for your answers', 'Received your response'],
  list_plans: ['Listing plans', 'Listed plans'],
  get_plan: ['Reading a plan', 'Read a plan'],
  get_release_commits: [
    'Reading commits since the last release',
    'Read commits since the last release',
  ],
  open_in_daybreak: ['Opening it in Daybreak', 'Opened it in Daybreak'],
};

const title = (t: ToolPart) => {
  const pair = TITLES[t.name] ?? [`Using ${t.name || 'a tool'}`, `Used ${t.name || 'a tool'}`];
  return t.status === 'running'
    ? `${pair[0]}…`
    : t.status === 'error'
      ? `${pair[0]} failed`
      : pair[1];
};

const pretty = (v: unknown) => {
  if (typeof v === 'string') {
    try {
      return JSON.stringify(JSON.parse(v), null, 2);
    } catch {
      return v;
    }
  }
  return JSON.stringify(v, null, 2);
};

/** A compact, expandable row for one tool call, live while it runs. */
export function ToolCard({ tool }: { tool: ToolPart }) {
  const hasInput = tool.input !== undefined && JSON.stringify(tool.input) !== '{}';
  const hasDetail = hasInput || Boolean(tool.output);
  const head = (
    <span className="flex items-center gap-2">
      <StatusIcon status={tool.status} />
      <span
        className={cn('text-[12.5px]', tool.status === 'error' ? 'text-danger' : 'text-fg-muted')}
      >
        {title(tool)}
      </span>
    </span>
  );
  if (!hasDetail) return <div className="py-0.5">{head}</div>;
  return (
    <details className="group min-w-0 py-0.5">
      <summary className="flex cursor-pointer list-none items-center gap-1 rounded outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        {head}
        <span
          aria-hidden="true"
          className="ml-1 text-[11px] text-fg-muted/70 transition-transform group-open:rotate-90"
        >
          ›
        </span>
        <span className="sr-only">Show details</span>
      </summary>
      <div className="mt-1.5 ml-6 flex min-w-0 flex-col gap-1.5">
        {hasInput && <Block label="Input" text={pretty(tool.input)} />}
        {tool.output && (
          <Block label={tool.status === 'error' ? 'Error' : 'Result'} text={pretty(tool.output)} />
        )}
      </div>
    </details>
  );
}

/**
 * One block of back-to-back tool calls. Calls to the same tool (often run in
 * parallel) share one row with a count, and expand to show each call.
 */
export function ToolActivity({ tools }: { tools: ToolPart[] }) {
  const byName = new Map<string, ToolPart[]>();
  for (const tool of tools) byName.set(tool.name, [...(byName.get(tool.name) ?? []), tool]);
  return [...byName.values()].map((calls, i) =>
    calls.length === 1 && calls[0] ? (
      <ToolCard key={i} tool={calls[0]} />
    ) : (
      <ToolRun key={i} calls={calls} />
    ),
  );
}

function ToolRun({ calls }: { calls: ToolPart[] }) {
  const failed = calls.filter((c) => c.status === 'error').length;
  const status: ToolPart['status'] = calls.some((c) => c.status === 'running')
    ? 'running'
    : failed === calls.length
      ? 'error'
      : 'done';
  const first = calls[0] as ToolPart;
  return (
    <details className="group/run min-w-0 py-0.5">
      <summary className="flex cursor-pointer list-none items-center gap-1 rounded outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          <StatusIcon status={status} />
          <span
            className={cn('text-[12.5px]', status === 'error' ? 'text-danger' : 'text-fg-muted')}
          >
            {title({ ...first, status })}
          </span>
          <span className="text-[12px] text-fg-muted tabular-nums">×{calls.length}</span>
          {status !== 'error' && failed > 0 && (
            <span className="text-[12px] text-danger">· {failed} failed</span>
          )}
        </span>
        <span
          aria-hidden="true"
          className="ml-1 text-[11px] text-fg-muted/70 transition-transform group-open/run:rotate-90 motion-reduce:transition-none"
        >
          ›
        </span>
        <span className="sr-only">Show each call</span>
      </summary>
      <div className="mt-0.5 ml-6 flex min-w-0 flex-col">
        {calls.map((tool, i) => (
          <ToolCard key={i} tool={tool} />
        ))}
      </div>
    </details>
  );
}

function Block({ label, text }: { label: string; text: string }) {
  return (
    <div>
      <p className="text-[10.5px] font-semibold tracking-wide text-fg-muted uppercase">{label}</p>
      <pre className="mt-0.5 max-h-40 overflow-auto rounded-md bg-surface-2 px-2.5 py-1.5 font-mono text-[11px] leading-4 whitespace-pre-wrap text-fg-muted [overflow-wrap:anywhere]">
        {text}
      </pre>
    </div>
  );
}

function StatusIcon({ status }: { status: ToolPart['status'] }) {
  if (status === 'running') {
    return (
      <span
        aria-hidden="true"
        className="size-3.5 animate-spin rounded-full border-[1.5px] border-fg/20 border-t-accent motion-reduce:animate-none"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-3.5 items-center justify-center rounded-full [&>svg]:size-2.5',
        status === 'done' ? 'bg-success/15 text-success' : 'bg-danger/15 text-danger',
      )}
    >
      {status === 'done' ? <CheckIcon /> : <CloseIcon />}
    </span>
  );
}
