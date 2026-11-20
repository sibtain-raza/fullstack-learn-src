import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const slosAlerts: LessonSource = {
  id: 'mk-slos-alerts',
  title: 'SLOs, error budgets and alerts that deserve a page: burn rates, runbooks and being on call',
  level: 'Advanced',
  summary:
    'Decide how reliable the marketplace has to be, in numbers: define an SLI and an SLO, turn the target into an error budget, alert on how fast the budget burns using two windows so incidents page and blips do not, validate that your alert rules use real metrics, and run on-call with runbooks and blameless reviews.',
  objectives: [
    'Define SLI, SLO and error budget, and convert a target into minutes of allowed downtime',
    'Compute a burn rate and the time to exhaustion, and explain why 14.4 pages and 1 files a ticket',
    'Write multi-window, multi-burn-rate alerts and verify them against synthetic incidents',
    'Check alert rules against the metrics the service really exports, and describe a good runbook, severity scheme and blameless postmortem',
  ],
  sections: [
    {
      heading: 'How reliable is reliable enough?',
      paragraphs: [
        'Nobody wants an unreliable system, and nobody can afford a perfectly reliable one: each extra "nine" costs roughly ten times more engineering and slows every change you make. The honest question is **how reliable does this need to be, for its users**, and the answer must be a number you can measure, or arguments about reliability never end. Three terms give you the vocabulary. An **SLI** (service level indicator) is a measurement of one aspect of the service as users experience it, usually a ratio of good events to total events: "the proportion of API requests that succeeded", or "the proportion that finished in under 300 ms". An **SLO** (service level objective) is the target for that SLI over a window: "99.9% of requests succeed, measured over 30 days". An **SLA** (agreement) is a contract with consequences (refunds) and should be looser than the SLO you run to.',
        'Choose SLIs that reflect **user experience**, measured as close to the user as practical (at the gateway or load balancer, not inside one service). For the marketplace: availability (the share of requests not answered with a 5xx), latency (the share answered within 300 ms), and for the checkout specifically the share of **paid orders that were also confirmed** to the buyer. Avoid causes as SLIs: CPU at 80% is not a user complaint. Prefer a few SLIs per critical journey to a wall of metrics.',
        'The arithmetic is simple and worth memorising. The **error budget** is the complement of the target: a 99.9% SLO allows 0.1% of events to be bad. Over 30 days that is **43 minutes and 12 seconds** of total outage (our test computes `DowntimeAllowed(0.999)` as 43m12s). A 99% target allows about **7.2 hours**; 99.99% allows only about **4.3 minutes**, less than the time to notice, page and respond to a single incident, which is why four nines cannot be reached by process alone. Pick a target your users and your team can actually afford, and write it down where a product owner can read it.',
      ],
    },
    {
      heading: 'The error budget is a decision tool',
      paragraphs: [
        'The budget turns reliability from a vague virtue into something you can **spend**. While budget remains, the team may ship risky changes, run experiments and deploy on Fridays; when it runs out, the agreed policy takes over (pause feature releases, spend the next sprint on reliability) until the window recovers. This ends the standing fight between "move fast" and "keep it stable": both are served by one shared number. The product owner sees reliability as a cost, and engineers see an overspent budget as a reason to stop and fix things, not a reproach.',
        '`Remaining(target, sli)` computes how much is left: with 1,000,000 requests of which 600 failed, the error rate is 0.06% against an allowance of 0.1%, so **40% of the budget remains**; at 0.2% bad the budget is overspent (negative). Track the remaining budget as a number on the team\'s dashboard, reviewed weekly, and treat a sudden drop as an incident to explain. A related caution: a budget you never spend is a signal that you are **too reliable** (or too slow to change); adjusting the target downward or shipping faster is legitimate.',
        'Budgets also suggest where to invest. If most of the budget is spent by one dependency (the payment provider\'s timeouts), the breaker and the saga are the right work. If it is spent by deploys, invest in canary releases and automatic rollback (the next phase). If it is spent by a single noisy endpoint, fix or isolate that endpoint. The budget tells you which of the earlier phases\' tools to reach for.',
      ],
    },
    {
      heading: 'Alerting on burn rate, with two windows',
      paragraphs: [
        'Naive alerts are either too jumpy ("5xx above 1% for one minute" pages on every blip) or too slow ("availability below 99.9% over 30 days" tells you after the damage is done). The robust approach alerts on the **burn rate**: how fast the budget is being consumed compared with the pace that would use exactly all of it by the end of the window. A **burn rate of 1** means "on track to spend the whole budget in 30 days". A burn rate of **14.4** means the error rate is 14.4 times the allowance, which uses **2% of the whole month\'s budget in one hour** and would exhaust it in about **50 hours** (the test computes both). That is clearly worth waking someone; a burn rate of 1 sustained for three days is a ticket to look at during working hours.',
        'To stop blips and finished incidents from paging, use **two windows** that must **both** exceed the threshold. The **long window** (1 hour) proves the problem is real and sizeable; the **short window** (5 minutes) proves it is **still happening now**. Our tests exercise it: a sustained 5% error rate pages. A **two-minute total outage** inside an hour is a 33x burn on the long window and fully hot on the short one, so it pages (it spends 4.6% of the monthly budget). A **20-second blip** is only a 5.6x burn, under 14.4, so it does not. An incident that **already ended** (the hour still shows errors but the last 5 minutes are clean) does **not** page, because the short window gates it. And a **steady leak of 0.15%** errors does not page (a 1.5x burn) but does fire the slow-burn rule as a **ticket**.',
        'The standard set from the Google SRE workbook uses three rules for a 30-day SLO: **fast burn** (14.4x over 1 hour and 5 minutes, page), **medium burn** (6x over 6 hours and 30 minutes, page), **slow burn** (1x over 3 days and 6 hours, ticket). They are written as Prometheus alert rules in `deploy/alerts.yml`, for example `(sum(rate(http_requests_total{code="5xx"}[1h])) / sum(rate(http_requests_total[1h])) > 14.4 * 0.001) and (... [5m] ... > 14.4 * 0.001)`. The latency objective uses the histogram bucket at exactly 0.3 seconds, which exists because we chose the buckets around the target.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/slo/slo.go',
          code: `// BurnRate says how fast the budget is being spent relative to the pace that would use exactly all of it by the
// end of the window. 1 means "exactly on budget"; 14.4 means "30 days of budget gone in about 2 days".
func BurnRate(errorRate, target float64) float64 { return errorRate / Budget(target) }

// Fires evaluates a rule given the error rate observed over its long and short windows: BOTH must burn faster
// than Factor. The long window proves it is real; the short window proves it is still happening.
func (r Rule) Fires(longErrorRate, shortErrorRate, target float64) bool {
	return BurnRate(longErrorRate, target) >= r.Factor && BurnRate(shortErrorRate, target) >= r.Factor
}

var Rules = []Rule{
	{Name: "fast burn", Long: time.Hour, Short: 5 * time.Minute, Factor: 14.4, PageNotTicket: true},
	{Name: "medium burn", Long: 6 * time.Hour, Short: 30 * time.Minute, Factor: 6, PageNotTicket: true},
	{Name: "slow burn", Long: 3 * 24 * time.Hour, Short: 6 * time.Hour, Factor: 1, PageNotTicket: false},
}`,
        },
      ],
      walkthrough: {
        title: 'An incident, minute by minute, through the fast-burn rule',
        steps: [
          'At 14:00 a bad deploy makes 5% of requests fail. The 5-minute error rate jumps to 5% immediately, a burn rate of 50, but the 1-hour rate is still near zero, so the rule does **not** fire yet: it will not page on a few minutes of trouble.',
          'By 14:15 the 1-hour error rate has climbed to about 1.25%, which is a burn of 12.5 (under 14.4). Still no page, and the problem is already visible on the dashboard.',
          'By about 14:18 the 1-hour rate crosses 1.44%: the burn passes 14.4 on both windows, the alert fires, and the on-call engineer is paged with a link to the runbook. Around 1.5% of the monthly budget has been spent so far.',
          'The engineer rolls back at 14:30. The 5-minute rate falls to zero within minutes, so the fast-burn alert **resolves** even though the 1-hour window still contains the incident: the short window stops it paging for something that has ended.',
          'The next day the team reviews it: how long to detect, how long to mitigate, how much budget it cost, and what change would have caught the bad deploy earlier (a canary), without assigning blame.',
        ],
      },
    },
    {
      heading: 'Alerts that work, runbooks and being on call',
      paragraphs: [
        'An alert rule that references a metric the service does not export **never fires**, and you find out during the outage. The repository has a test that parses `deploy/alerts.yml`, extracts every metric name from each expression, and checks it against the metrics the service really exposes (counters directly; histograms with their `_bucket`, `_sum` and `_count` suffixes). A renamed counter now fails the build instead of silently disarming a page. Add the same idea to dashboards and run the alert rules through `promtool check rules` and `promtool test rules` (synthetic series with expected firing times) in CI.',
        'The rules for good alerting are short. **Page only for something a human must act on now and that users feel**; everything else is a ticket or a dashboard. Every page needs a **runbook**: a short document linked from the alert (`runbook:` annotation) that says what the alert means, how to confirm it, the first three things to try (check the dashboard, check the last deploy, roll back), who else to call, and how to tell it is fixed. Alerts that are routinely ignored or auto-resolved train people to ignore pages: delete or fix them. Measure **alert fatigue** (pages per on-call shift, share that needed action) and treat a bad number as an incident in itself.',
        'Being **on call** is a practice, not a person. Rotate so that nobody carries it for long, pay or compensate for it, keep the rotation **at least two people** deep (primary and secondary), and make handover explicit. Classify incidents by severity (users cannot pay is high; a slow report is low) so response matches impact. During an incident, one person **commands** (decides, delegates), one **communicates** (status page, stakeholders), and others investigate; **mitigate first, diagnose later** (rollback, a feature flag, failover) and write what you did in a timeline as you go.',
        'After a significant incident hold a **blameless postmortem**: a written account of what happened, the impact (including budget spent), the timeline, the contributing factors, and a short list of **follow-up actions with owners and dates**. Blameless does not mean consequence-free; it means the question is "what about our system allowed a reasonable person to make this mistake?", not "who did it?". People who fear blame hide information, and the next incident is worse. Track the follow-ups to completion; a postmortem whose actions are never done is theatre.',
      ],
      callout: {
        tone: 'tip',
        title: 'Start with two SLOs, not twenty',
        body: 'Define one availability SLO and one latency SLO for your most important journey (checkout), measure them at the edge, and add the two burn-rate pages. A small set you act on beats a large set that nobody trusts. Add more only when a real incident shows a gap.',
      },
    },
  ],
  takeaways: [
    'An SLI measures user experience as a good/total ratio, an SLO is the target over a window, and the error budget is the allowed failure: 99.9% over 30 days is 43m12s, 99% is 7.2 hours, 99.99% about 4.3 minutes.',
    'Use the budget as a shared decision tool: ship while it remains, shift to reliability when it is spent, and invest where it is being consumed.',
    'Alert on burn rate with two windows that must both exceed the threshold: 14.4x over 1 hour and 5 minutes pages, 6x over 6 hours and 30 minutes pages, 1x over 3 days is a ticket.',
    'A 2-minute outage pages (33x), a 20-second blip does not (5.6x), an ended incident does not, and a 0.15% leak is a ticket; test rules with synthetic incidents.',
    'Verify alert rules only use exported metrics, give every page a runbook, rotate on-call with severity and roles, mitigate first, and hold blameless postmortems with tracked actions.',
  ],
  recall: [
    {
      prompt: 'How much downtime does a 99.9% SLO allow in 30 days?',
      answer: 'About 43 minutes and 12 seconds (the 0.1% error budget over 30 days).',
    },
    {
      prompt: 'What does a burn rate of 14.4 mean?',
      answer: 'The error rate is 14.4 times the allowance: it spends 2% of the monthly budget in one hour and would use all of it in about 50 hours.',
    },
    {
      prompt: 'Why must both a long and a short window exceed the threshold?',
      answer: 'The long window shows the problem is real and sustained; the short window shows it is still happening, so finished incidents and brief blips do not page.',
    },
    {
      prompt: 'Why test the alert rules against the exported metrics?',
      answer: 'A rule that refers to a metric the service does not export never fires, so the page is missing exactly when you need it; a test fails the build when a name drifts.',
    },
  ],
  exercises: [
    {
      title: 'A latency SLO from the histogram',
      prompt:
        'Write `LatencySLI(buckets map[float64]uint64, total uint64, threshold float64) (SLI, error)` that returns the share of requests at or under `threshold` seconds using the cumulative histogram buckets from `/metrics`, and **errors** if no bucket boundary equals the threshold (an SLO measured by interpolation is not exact). Test with buckets `{0.1: 700, 0.3: 980, 1: 998}` and total 1,000: threshold 0.3 gives 98%; threshold 0.2 returns an error; and a 99% latency SLO shows the budget overspent.',
      hints: [
        'Histogram buckets are cumulative: the `le="0.3"` count already includes everything under 0.1.',
        'Compare floats with a small tolerance, or look the threshold up in the map directly because it came from the same constants.',
        'Use `Remaining(0.99, sli)` and assert it is negative when 98% of requests were fast enough.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/slo/latency.go',
          code: `// LatencySLI is the share of requests that finished within threshold seconds, read from cumulative histogram
// buckets. It refuses a threshold with no bucket of its own, because interpolating would make the SLO approximate.
func LatencySLI(buckets map[float64]uint64, total uint64, threshold float64) (SLI, error) {
	good, ok := buckets[threshold]
	if !ok {
		return SLI{}, fmt.Errorf("slo: no histogram bucket at %v seconds; add one so the objective is measured exactly", threshold)
	}
	return SLI{Good: float64(good), Total: float64(total)}, nil
}`,
        },
      ],
      explanation:
        'Choosing buckets around the objective earlier makes this exact. If someone later changes the bucket list, this function fails loudly instead of quietly reporting a number that is only approximately right.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'An slo package in your marketplace with budget, burn rate and multi-window rules tested against synthetic incidents, a deploy/alerts.yml with fast, medium and latency alerts, a test that fails if a rule uses a metric the service does not export, and a one-page runbook for the fast-burn alert.',
    minutes: 110,
    steps: [
      'Write `SLI`, `Budget`, `DowntimeAllowed`, `BurnRate`, `TimeToExhaustion` and `Remaining` with tests that produce 43m12s for 99.9%, 14.4 giving 2% per hour, and 40% remaining in the 600-in-a-million example.',
      'Write the `Rule` type and the three standard rules, and test four incidents: a sustained 5% outage pages, a 20-second blip does not, an ended incident does not, and a 0.15% leak is a ticket only.',
      'Write `deploy/alerts.yml` with the two burn alerts and the latency alert, and the test that parses it and checks every metric name against the exported ones (including histogram suffixes).',
      'Write `docs/runbooks/api-errors.md`: what the alert means, how to confirm it on the dashboard, the first three actions, who to call, and how to know it is fixed; then write a short blameless postmortem template.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A team sets a 99.99% availability SLO. What does the budget allow over 30 days?',
      [
        'About 4.3 minutes of total outage',
        'About 43 minutes of total outage',
        'About 7.2 hours of total outage',
        'About 3 days of total outage',
      ],
      0,
      'The budget is 0.01% of 30 days, about 4.3 minutes, shorter than the time to detect and respond to one incident.',
    ),
    q(
      undefined,
      'The 1-hour error rate shows a 14x burn, but the last 5 minutes are clean because the problem was fixed. What should the fast-burn alert do?',
      [
        'Stay quiet or resolve, because the short window is not burning',
        'Page anyway, because the long window is above the threshold',
        'Page twice, once for each of the two windows involved',
        'Wait until the 1-hour window also falls below the threshold',
      ],
      0,
      'Both windows must exceed the threshold. The clean short window shows the incident has ended, so it must not keep paging.',
    ),
    q(
      undefined,
      'What does the error budget policy say should happen when the budget is spent?',
      [
        'Pause risky feature releases and focus on reliability until it recovers',
        'Raise the SLO target so that the budget becomes larger again',
        'Switch off all alerts until the end of the measurement window',
        'Add more engineers to the on-call rota for the next quarter',
      ],
      0,
      'The budget is a shared decision tool: once spent, reliability work takes priority, which is agreed in advance.',
    ),
    q(
      'Spot the bug',
      'Why will this alert never fire?',
      [
        'It uses a metric name the service does not export',
        'It uses a five minute window instead of a one hour one',
        'It has a severity label of page instead of the label ticket',
        'It divides by the total number of requests in the window',
      ],
      0,
      'A rule referring to a misspelled or renamed metric evaluates to nothing and never fires. Test alert rules against the exported metrics.',
      `- alert: ErrorBudgetFastBurn
  expr: |
    sum(rate(http_request_errors_total[1h])) / sum(rate(http_requests_total[1h])) > 14.4 * 0.001
  # the service exports http_requests_total{code="5xx"}; there is no http_request_errors_total`,
    ),
    q(
      undefined,
      'Which SLI best reflects what a user experiences?',
      [
        'The share of requests at the gateway answered successfully',
        'The CPU utilisation of the busiest application server',
        'The number of goroutines running in the orders service',
        'The free memory on the database primary at that moment',
      ],
      0,
      'SLIs should measure outcomes users feel, at the edge. CPU, goroutines and memory are causes, not experiences.',
    ),
    q(
      undefined,
      'An outage ends and the team meets to review it. Which framing fits a blameless postmortem?',
      [
        'What about our system let a reasonable person make this mistake?',
        'Who deployed the change that caused the incident on that day?',
        'Which engineer should be given a formal warning after this?',
        'How can we avoid writing anything down about this incident?',
      ],
      0,
      'Blameless reviews look for system causes and fixable conditions so that people share information freely and the follow-ups actually prevent repeats.',
    ),
  ],
};
