import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const incidentManagement: LessonSource = {
  id: 'incident-management',
  title: 'Running production: SLOs, on-call, incident response and blameless postmortems',
  level: 'Advanced',
  summary:
    'What happens after you ship: defining reliability with SLIs, SLOs and error budgets, building alerts that page for symptoms and not causes, handling an incident with clear roles and mitigation before diagnosis, writing runbooks, and learning from failures with blameless postmortems and follow-ups that actually get done.',
  objectives: [
    'Define SLIs, SLOs and an error budget for a service and use them to make release decisions',
    'Design alerts that page on user-visible symptoms, with a runbook for each page',
    'Run an incident with roles, a timeline and mitigation first, diagnosis second',
    'Write a blameless postmortem with contributing factors and tracked action items',
  ],
  sections: [
    {
      heading: 'Shipping is the start, not the end',
      paragraphs: [
        'In a product company your code is not done when it merges. It is done when it **runs reliably for users**, and someone is responsible for it at 3 a.m. Most engineers on a backend team join an **on-call rotation**: for a week at a time one person (the primary, with a secondary as backup) receives the pages for the services the team owns. This is called "you build it, you run it", and it is why the earlier lessons on observability, timeouts and resilience matter: the engineer who writes a missing timeout is often the one woken by its absence.',
        'This lesson covers the human and organisational half of reliability: how to **decide how reliable a service needs to be**, how to be told when it is not, how to respond, and how to improve. It follows the practices of Google\'s Site Reliability Engineering books, which most large companies have adopted in some form. The tools differ (PagerDuty or Opsgenie, Grafana or Datadog, Slack or Teams), but the concepts are the same.',
        'One framing helps throughout. Reliability is a **feature with a cost**: going from 99.9% to 99.99% availability costs far more than the first nine, and users may not notice. The goal is not "never fail", which is impossible and would stop all change, but **fail rarely enough, recover quickly enough, and learn every time**.',
      ],
    },
    {
      heading: 'SLIs, SLOs and the error budget',
      paragraphs: [
        'You cannot manage reliability you have not defined. A **service level indicator (SLI)** is a measurement of how the service behaves **from the user\'s side**, usually a ratio of good events to all events: the fraction of requests that succeeded (availability), the fraction answered in under 300 ms (latency), or the fraction of records processed correctly and on time (freshness or correctness). A **service level objective (SLO)** is the target for it over a window: "99.9% of requests succeed, measured over 30 days". An **SLA** (agreement) is the contractual promise to customers, with refunds if broken, and is set looser than the internal SLO so that you have a margin.',
        'The SLO implies an **error budget**: the amount of unreliability you are allowed. A 99.9% SLO over 30 days permits 0.1% bad events, which for continuous time is about **43 minutes** of full outage (30 days × 24 h × 60 min × 0.001). The budget turns an argument ("is it stable enough to release?") into arithmetic. While the budget is healthy, the team ships features quickly and may take risks. When it is **exhausted**, the team slows feature work and spends effort on reliability until it recovers. That aligns product and engineering: nobody is asked to be perfect, and nobody can ignore failures forever.',
        'Choosing SLIs well is the craft. Measure what **users experience**, preferably at the load balancer or gateway, not what is easy: "CPU under 80%" is not an SLI, and a service that is up but returns errors to every request has a perfect "uptime" and a terrible SLI. Use **percentiles, not averages**, for latency (the p99 shows the slow tail that the average hides), keep to **two or three SLIs per service** (availability and latency for a request path, freshness for a pipeline), and set the target from what users need and what you can sustain, not from 100%. The CloudWatch lesson showed how to compute these from metrics.',
        'Alerting on the SLO uses **burn rate**: how fast you are consuming the budget. A burn rate of 1 uses it exactly over the window; 14.4 would consume a 30-day budget in about two days. The recommended pattern pairs a **fast-burn** alert (high burn rate over a short window, such as 14.4× over 1 hour, which pages immediately) with a **slow-burn** alert (a lower rate over a longer window, such as 1× over 3 days, which opens a ticket). This catches both sharp outages and slow leaks, and ignores brief blips that do not threaten the budget.',
      ],
      code: [
        {
          lang: 'yaml',
          file: 'slo.yml',
          code: `# SLO definition (kept in Git, reviewed like code)
service: checkout-api
slos:
  - name: availability
    sli: "good = HTTP responses with status < 500 ; total = all HTTP responses (measured at the load balancer)"
    target: 99.9%
    window: 30d                       # error budget: 0.1% = about 43 minutes of full outage
  - name: latency
    sli: "good = requests answered in < 300 ms ; total = all requests"
    target: 99%
    window: 30d

# Prometheus-style burn-rate alerts (error ratio over a window / allowed error ratio 0.001)
alerts:
  - name: CheckoutFastBurn            # pages a human right now
    expr: |
      (sum(rate(http_requests_total{service="checkout",code=~"5.."}[1h]))
       / sum(rate(http_requests_total{service="checkout"}[1h]))) > (14.4 * 0.001)
    severity: page
    runbook: https://wiki.example.com/runbooks/checkout-5xx
  - name: CheckoutSlowBurn            # opens a ticket for working hours
    expr: |
      (sum(rate(http_requests_total{service="checkout",code=~"5.."}[3d]))
       / sum(rate(http_requests_total{service="checkout"}[3d]))) > (1 * 0.001)
    severity: ticket`,
        },
      ],
    },
    {
      heading: 'Alerts that deserve a page',
      paragraphs: [
        'A page wakes a person, so it must be worth waking for. The rule from the observability lesson applies: **alert on symptoms that users feel** (errors, slowness, failed checkouts), not on causes (high CPU, a restart, a full queue that is draining fine). Causes belong on dashboards and in tickets; they are for diagnosis once a symptom has fired. A useful test for every paging alert: is it **urgent**, **actionable**, and does it **need a human now**? If it can wait until morning, it is a ticket. If the answer is always "restart it", automate the restart. If it fires and nobody does anything, delete it.',
        '**Alert fatigue** is the main failure of on-call. When pages are mostly noise, people stop trusting them, sleep badly, quit the rotation, and eventually miss the real one. Treat every page as a bug in the alerting if it did not need a human. Review the pages after each rotation: how many were actionable, how many were duplicates, and which alert fired most. Keep the number of pages per on-call shift low (a common target is no more than two incidents in a 12-hour shift), group related alerts so one outage is one page, and set sensible **severity levels** with different routes: SEV1 pages immediately, SEV3 creates a ticket.',
        'Every paging alert needs a **runbook**: a short document that answers "I was just woken up; what do I do?". It states what the alert means and the likely user impact, the **first checks** with links to the right dashboard and log query, the **common causes** and the fix or mitigation for each (roll back, scale out, fail over, disable a feature flag), and **who to escalate to** with contact details. Write it for someone tired, new to the service and under pressure: numbered steps, exact commands, no assumed knowledge. Runbooks go stale quickly, so the on-call person fixes the runbook as part of resolving the page, and a runbook that is never used is a candidate for deletion or automation.',
      ],
    },
    {
      heading: 'Handling an incident: mitigate first',
      paragraphs: [
        'An **incident** is any event that degrades the service beyond what the SLO allows. The most important principle is to **mitigate before you diagnose**. The goal during an incident is to stop user harm as quickly as possible, not to understand the root cause. Understanding comes later, in calm. The fastest mitigations are usually boring: **roll back** the latest deploy, **turn off the feature flag**, **scale out**, **fail over** to another region or replica, **shed load**, or **restart**. A rollback that takes five minutes and restores service beats an hour spent finding the bug while customers are failing. This is why the CI/CD and deployment lessons stress rollbacks, flags and canaries: they are your mitigation tools.',
        'For anything beyond a trivial blip, work with **clear roles** so that people do not all debug the same thing or nobody communicates. The **incident commander** (IC) coordinates: they decide, delegate and keep the picture, and they do **not** debug. The **operations lead** (or "ops") investigates and applies changes. The **communications lead** posts updates to stakeholders and to the status page, so that engineers are not interrupted by questions. A **scribe** keeps a **timeline** of what was observed and done, with timestamps, in one shared channel or document. For a small incident one person may hold several roles, but naming them aloud ("I am IC, you are ops") removes the confusion.',
        'Communicate on a regular schedule, even when there is nothing new ("still investigating, next update in 20 minutes"), because silence causes more escalations and anxiety than bad news. Declare a **severity** at the start (the impact on users and revenue decides it), and raise it if it grows. Keep one **incident channel** and one source of truth, and make changes **deliberately and announced** ("I am rolling back release 412 now"), because uncoordinated changes make the situation harder to understand. Be wary of **hero debugging** at 3 a.m.: if you are stuck for 15 minutes, escalate, because pulling in a second engineer is the process working, not a failure.',
        'The incident is **resolved** when the user impact has ended and the SLI is back within the objective, not when the root cause is known. Afterwards, capture the timeline while memories are fresh, decide on severity for a postmortem (any incident that burned a large part of the error budget, lost data, or needed manual heroics deserves one), and allow people to rest: an exhausted on-call engineer is a reliability risk for the next incident.',
      ],
      walkthrough: {
        title: 'A fast-burn page at 02:10: from alert to mitigation',
        steps: [
          '**02:10, the page.** `CheckoutFastBurn` fires: 5xx responses are at 6% of requests (budget burn about 60× normal). The on-call engineer acknowledges within five minutes, opens the runbook linked in the alert, and declares a **SEV2** in the incident channel.',
          '**02:14, first checks.** The runbook says to look at the deploy history and the dependency dashboard. A release of `checkout-api` went out at 01:55, fifteen minutes before the errors began. Latency to the payments dependency looks normal.',
          '**02:16, mitigate, do not debug.** The engineer decides to **roll back** release 412 using the standard pipeline command, and announces it in the channel ("rolling back 412 to 411 now"). They do not read the diff yet.',
          '**02:21, confirm.** The rollback completes. Within three minutes the 5xx ratio drops from 6% to 0.1% and the latency SLI recovers. The engineer keeps watching for ten minutes in case of a second wave, and posts "mitigated, monitoring" to the status page.',
          '**02:35, resolve and hand over.** The SLI has stayed healthy, so the incident is **resolved** (impact lasted about 25 minutes, roughly 60% of the month\'s error budget). The engineer saves the timeline, files a ticket to investigate release 412 in daylight, and schedules a postmortem.',
          '**Next day, investigate.** With no one under pressure, the team finds the cause: a new database query without an index, which saturated the connection pool, as in the connection pool lesson. The fix is deployed behind a flag, with a load test added to CI as an action item.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'The first question is "what changed?"',
        body: 'Most incidents follow a change: a deploy, a config edit, a flag flip, a traffic spike, an expiring certificate. Check recent changes first, and if one lines up with the start of the problem, reverse it before you understand it.',
      },
    },
    {
      heading: 'Blameless postmortems that change something',
      paragraphs: [
        'A **postmortem** (or incident review) is a written analysis done after a significant incident, with one purpose: to make the system and the process better. It must be **blameless**. This does not mean nobody is accountable. It means the review asks "**how did the system let this happen?**" and not "who made the mistake?". People make mistakes constantly, so if a single error can take down production, the real finding is that nothing stopped it: no review, no canary, no limit, no test. If people fear punishment, they hide information, and the next incident is worse because the facts never reached anyone who could fix them.',
        'A good postmortem document contains: a short **summary** and the **impact** (who was affected, for how long, how much of the error budget, any data loss); a **timeline** with timestamps from the first symptom to resolution, including detection and response delays; the **contributing factors** (rarely one "root cause", usually several things that had to line up: a missing alert, an untested migration, a confusing runbook); what went **well** (the rollback was quick, the alert was accurate); what went **badly or by luck**; and a list of **action items** with an owner and a due date each. Techniques such as **"five whys"** help, provided you keep asking why the *system* allowed it and stop before you reach a person.',
        'The action items decide whether the postmortem was worth writing. Prefer **systemic fixes** to "be more careful": an automated check that rejects the migration, a canary that would have caught it, a limit on the connection pool, a better alert. Classify actions as **prevent** (stop it happening), **detect** (find it faster) and **mitigate** (recover faster), and give each a ticket in the normal backlog, with an owner. The most common failure is a beautiful document whose actions are never done, so **track completion** in a recurring review and let unfinished high-priority items count against planned work. Share postmortems widely: another team\'s incident is the cheapest lesson you will get.',
        'Finally, practise before you need it. **Game days** (planned failure drills, such as killing a dependency in staging or in production with a safety net), **chaos experiments**, and **on-call shadowing** for new engineers make the first real incident less frightening. Keep the rotation humane: handover notes between shifts, compensation or time off for night pages, and a rule that a person who handled a bad night does not work the next morning.',
      ],
      code: [
        {
          lang: 'markdown',
          file: 'postmortem-template.md',
          code: `# Postmortem: Checkout 5xx after release 412 (SEV2)

**Date:** 2026-03-14   **Duration:** 25 min   **Author:** on-call   **Status:** reviewed

## Summary and impact
Release 412 added a query that saturated the database connection pool. 6% of checkout
requests failed for 25 minutes. About 60% of the monthly availability error budget was used.
No data was lost.

## Timeline (UTC)
- 01:55  Release 412 deployed (all instances, no canary)
- 02:10  CheckoutFastBurn paged on-call (alert fired 12 min after the first errors)
- 02:16  Decision: roll back rather than debug
- 02:21  Rollback complete; 5xx returned to baseline by 02:24
- 02:35  Incident resolved

## Contributing factors  (not "who", but "how did the system allow it")
1. The new query had no index; staging data is too small to show it.
2. The release went to 100% of instances at once. No canary.
3. The alert needed 12 minutes of burn to fire; the pool metric had no alert.
4. The runbook did not mention checking recent deploys first.

## What went well
Rollback was one command and took 5 minutes. The alert was accurate. Roles were clear.

## What went badly, or by luck
It happened at 02:10 when traffic is low. At peak the budget would have been gone in minutes.

## Action items  (each has an owner and a date; tracked in the backlog)
| Type     | Action                                                     | Owner | Due        |
|----------|------------------------------------------------------------|-------|------------|
| Prevent  | Add a CI check that runs EXPLAIN on new queries            | Ana   | 2026-04-01 |
| Prevent  | Canary: 5% of traffic for 10 min before full rollout       | Ben   | 2026-04-15 |
| Detect   | Alert when pool usage > 80% for 2 minutes                  | Chen  | 2026-03-25 |
| Mitigate | Add "check recent deploys" as step 1 of the checkout runbook | Ana | 2026-03-20 |`,
        },
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Google\'s free [Site Reliability Engineering](https://sre.google/sre-book/table-of-contents/) book and [The Site Reliability Workbook](https://sre.google/workbook/table-of-contents/) are the source for SLOs, error budgets, burn-rate alerting ([chapter 5](https://sre.google/workbook/alerting-on-slos/)) and postmortem culture ([chapter 15](https://sre.google/sre-book/postmortem-culture/)). PagerDuty publishes its [incident response documentation](https://response.pagerduty.com/) openly, covering roles and the on-call process, and Atlassian\'s [incident management handbook](https://www.atlassian.com/incident-management) is a good complement. For writing the documents, read [Etsy\'s debriefing facilitation guide](https://extfiles.etsy.com/DebriefingFacilitationGuide.pdf) and John Allspaw\'s writing on blameless culture.',
      ],
    },
  ],
  takeaways: [
    'Define reliability from the user\'s side: an SLI measures it, an SLO sets the target, and the error budget is what you may spend.',
    'A 99.9% SLO over 30 days allows about 43 minutes of full outage; an exhausted budget shifts effort from features to reliability.',
    'Page on user-visible symptoms using burn-rate alerts, and give every page a runbook; delete or automate alerts that need no human.',
    'In an incident, mitigate first (roll back, flag off, scale, fail over) and diagnose later; always ask what changed.',
    'Use roles (commander, ops, communications, scribe), regular updates and one incident channel.',
    'Blameless postmortems find contributing factors and produce owned, tracked action items: prevent, detect and mitigate.',
  ],
  recall: [
    {
      prompt: 'Define SLI, SLO and error budget, with an example.',
      answer: 'SLI: a measurement from the user\'s side (fraction of requests under 300 ms). SLO: the target for it over a window (99% over 30 days). Error budget: the allowed failure, 100% minus the SLO (1% of requests), which can be spent on change.',
    },
    {
      prompt: 'How many minutes of full outage does a 99.9% SLO allow over 30 days?',
      answer: 'About 43 minutes: 30 days × 24 hours × 60 minutes × 0.001 = 43.2 minutes.',
    },
    {
      prompt: 'What makes an alert worth paging for?',
      answer: 'It signals a user-visible symptom, it is urgent, it is actionable, and it needs a human now. Otherwise it should be a ticket, a dashboard item or an automated fix.',
    },
    {
      prompt: 'What is the first priority in an incident, and what is the first question?',
      answer: 'Mitigate (stop user harm) before diagnosing. The first question is "what changed?", since most incidents follow a deploy, config or flag change that you can reverse.',
    },
    {
      prompt: 'What does blameless mean in a postmortem, and what makes it worthwhile?',
      answer: 'It asks how the system allowed the failure rather than who erred, so information is shared freely. It is worthwhile only if the action items are specific, owned, dated and actually completed.',
    },
  ],
  exercises: [
    {
      title: 'Define reliability for a service and handle a page',
      prompt:
        'A `search-api` serves a website. (1) Propose two SLIs, an SLO for each with a 30-day window, and compute the error budget in minutes for the availability SLO. (2) Write the fast-burn and slow-burn alert conditions in words, and say which one pages. (3) Write a five-step runbook for "search 5xx spike". (4) At 14:00 the alert fires, a deploy went out at 13:50, and the dependency dashboard is green. Say what you do in the first 15 minutes, and write three action items for the postmortem (one each to prevent, detect and mitigate).',
      hints: [
        'Availability and latency measured at the load balancer are the standard pair for a request path.',
        'Budget minutes = window minutes × (1 − SLO). For 99.95% over 30 days that is 43,200 × 0.0005.',
        'The fast-burn alert uses a high burn rate over a short window and pages; the slow-burn uses a low rate over days and opens a ticket.',
        'A recent deploy and a green dependency dashboard point to a rollback as the first move.',
      ],
      solution: [
        {
          lang: 'markdown',
          file: 'search-api-reliability.md',
          code: `## SLIs and SLOs (30 days)
- Availability: good = responses with status < 500; total = all responses, at the load balancer. SLO 99.95%.
  Budget = 43,200 min x 0.0005 = about 21.6 minutes of full outage.
- Latency: good = requests answered in < 400 ms; SLO 99% (budget: 1% of requests may be slower).

## Alerts
- Fast burn (PAGE): 5xx ratio over the last hour above 14.4 x 0.0005 = 0.72%. Means the 30-day budget would be gone in about 2 days.
- Slow burn (TICKET): 5xx ratio over 3 days above 1 x 0.0005. Catches slow leaks without waking anyone.

## Runbook: search 5xx spike
1. Open the search-api dashboard (link) and confirm the 5xx ratio and which endpoint.
2. Check deploys and flag changes in the last hour (link to deploy history). If one matches, roll back: ./rollback search-api.
3. If no recent change, check dependencies: index cluster health, connection pool usage, upstream latency (links).
4. Mitigate: scale out (./scale search-api 2x), or disable the new ranking flag, or fail over to the standby index.
5. Escalate to the search team lead (pager group "search-primary") if not mitigated within 20 minutes.

## At 14:00 (deploy at 13:50, dependencies green)
- 14:02 Acknowledge, declare SEV2, open the runbook. 14:05 Deploy history shows release 88 at 13:50.
- 14:07 Announce and roll back release 88 (mitigate before diagnosing). 14:15 Confirm the 5xx ratio is back to baseline, post an update.
- Later, in daylight: reproduce with release 88 and find the cause.

## Postmortem action items
- Prevent: run the new ranking query against production-sized data in CI before release.
- Detect: alert on p99 latency and error ratio per endpoint within 5 minutes of a deploy.
- Mitigate: automatic rollback if the error ratio exceeds 2% during a canary.`,
        },
      ],
      explanation:
        'The budget is the window length times the allowed failure ratio. The burn-rate alerts separate sharp outages (page) from slow leaks (ticket). The runbook is ordered so that the cheapest mitigation (check changes and roll back) comes before deeper investigation, and the actions cover prevention, detection and mitigation with specific systemic changes instead of "be careful".',
    },
  ],
  lab: {
    module: 'production',
    goal: 'An SLO definition with burn-rate alerts for a small service, a runbook, and a written blameless postmortem for a failure you cause and detect on purpose.',
    minutes: 60,
    steps: [
      'Take any service you have built in this path. Write its two SLIs and SLOs in a `slo.yml`, and compute the error budget in minutes. Expose the request counters you need (Micrometer metrics and a Prometheus or CloudWatch query).',
      'Write the fast-burn and slow-burn alert rules and a runbook for the page. Make the runbook specific: real dashboard links, real commands, and a rollback step.',
      'Cause a failure on purpose: deploy a version with a slow query or a missing timeout in a test environment (or flip a flag that injects errors). Watch your alert fire, follow only your runbook, and note where it was unclear.',
      'Mitigate by rollback or flag, then write the postmortem using the template: timeline, contributing factors, what went well and badly, and four action items with owners and dates.',
      'Fix the runbook gaps you found, and add the action item that would have prevented the failure (a test, a canary or a limit).',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'A service has a 99.9% availability SLO over 30 days. Roughly how much total outage fits in the error budget?',
      [
        'About 43 minutes of full outage over the window',
        'About 4 minutes and 20 seconds of outage over the window',
        'About 7 hours of full outage spread over the 30 days',
        'About 1 second of outage for each day of the window',
      ],
      0,
      '30 days × 24 hours × 60 minutes = 43,200 minutes, and 0.1% of that is 43.2 minutes. Each extra nine divides the budget by ten.',
      `// SLO: 99.9% over 30 days\n// minutes = 30 * 24 * 60 = 43,200\n// budget  = 43,200 * (1 - 0.999)`,
    ),
    q(
      'Which is better',
      'Which alert is best to page the on-call engineer at night?',
      [
        'The checkout error ratio is burning the budget at 14 times the allowed rate',
        'CPU use on one of the eight application servers is above 85 percent',
        'A single application instance restarted once in the last hour',
        'The disk on a log server is more than 70 percent full this week',
      ],
      0,
      'Page on user-visible symptoms that need a human now. High CPU, a single restart and a slowly filling disk are causes or early warnings, and belong in dashboards and tickets.',
    ),
    q(
      undefined,
      'At 02:10 errors start, and a deploy went out at 01:55. What is the best first action?',
      [
        'Roll back the deploy to restore service, then investigate in daylight',
        'Read the whole diff of the release to find the exact faulty line',
        'Restart every instance, one at a time, to see if errors persist',
        'Wait for more data so the root cause can be confirmed with certainty',
      ],
      0,
      'During an incident the priority is to stop user harm. A recent change that lines up with the start of the problem is reversed first, and understanding the cause comes later, when nobody is under pressure.',
    ),
    q(
      'Spot the bug',
      'What is wrong with this postmortem finding?',
      [
        'It blames a person instead of asking how the system allowed the error',
        'It is too short to count as a contributing factor in the review',
        'It should name the manager who approved the release as well',
        'It should wait until the person has apologised to the whole team',
      ],
      0,
      'A blameless review asks how the system let a single mistake reach production (no review, no canary, no test). Naming and blaming a person makes people hide information, so the next incident is worse.',
      `Root cause: Dave pushed a bad query to production without checking it.\nAction: Dave must be more careful.`,
    ),
    q(
      undefined,
      'Which action item makes a postmortem most likely to prevent a repeat?',
      [
        'Add a CI check that fails when a new query has no usable index, owned and dated',
        'Remind all engineers to review their queries more carefully before each release',
        'Ask the author of the query to write an apology in the team channel',
        'Add a note to the wiki that queries without indexes can cause incidents',
      ],
      0,
      'Systemic, automated, owned and dated actions work. Reminders, apologies and wiki notes depend on people remembering, and are not tracked.',
    ),
    q(
      undefined,
      'An alert pages the on-call engineer every week, and the fix is always "restart the worker". What should the team do?',
      [
        'Automate the restart, and keep a ticket to fix the underlying cause',
        'Keep paging a human, because human judgement is always more reliable',
        'Raise the alert threshold so that it fires less often and wakes fewer people',
        'Silence the alert for the rota, since it has been fixed every time',
      ],
      0,
      'An alert with a fixed, mechanical response should be automated so that it stops waking a person, while the underlying cause is tracked. Silencing or raising the threshold hides a real problem.',
    ),
  ],
};
