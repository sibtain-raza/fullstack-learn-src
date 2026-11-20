import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const featureFlagsRelease: LessonSource = {
  id: 'mk-feature-flags-release',
  title: 'Releasing without fear: feature flags, percentage rollouts, a kill switch and a canary that aborts itself',
  level: 'Advanced',
  summary:
    'Separate deploying code from releasing a feature: ship new code switched off, turn it on for a stable share of users, watch the exposed group against everyone else, abort automatically if it does worse, and keep a kill switch that works in seconds. Includes a measured percentage rollout, monotonic ramps and a controller tested on a healthy and a failing release.',
  objectives: [
    'Explain why deploying and releasing are different acts and how a flag separates them',
    'Implement a flag store with an off-by-default zero value, allow and deny lists, and a stable percentage rollout',
    'Show that raising a percentage only adds users, and that different flags pick different people',
    'Write a canary controller that advances through stages, compares the cohort with a baseline, and turns the flag off on a bad signal',
  ],
  sections: [
    {
      heading: 'Deploying is not releasing',
      paragraphs: [
        'Until now a release meant a deploy: the new code starts running and every user gets it at once. That couples two different decisions. **Deploying** is a technical act: put a new version on the servers. **Releasing** is a product act: let users see a behaviour. When they are the same event, every deploy is a gamble on every feature in it, a rollback undoes unrelated work, and a change that needs a week of careful exposure cannot wait for the next deploy window.',
        'A **feature flag** separates them. The new checkout code is merged and deployed **dark**: it is in production but a conditional keeps it from running. `if flags.On("new-checkout", user)` chooses between the old and new path. Releasing becomes a configuration change that takes effect on the next request, with no deploy, and undoing it is the same change reversed. That makes **small, frequent deploys** safe, which in turn makes each one easier to understand and to roll back, and it lets a risky feature reach 1% of users, then 10%, then everyone, while you watch.',
        'Flags have a cost, and honest teams name it. Every flag is a **branch in the code** that multiplies the states you must test (two flags is four combinations). Flags left in place after a release become permanent clutter and a source of mystery bugs. So give each release flag an owner and an expiry, and delete the flag and the old path once the rollout is complete. Distinguish **release flags** (short-lived, for rollout), **kill switches** (long-lived, to disable an expensive or risky capability during an incident), and **permission flags** (who may use a paid feature, really a product rule rather than a rollout tool).',
      ],
    },
    {
      heading: 'A flag store with safe defaults',
      paragraphs: [
        'The `flags.Store` holds named flags and is safe to read and update from many goroutines at once (a read-write lock, tested under the race detector). A `Flag` has four controls: `Enabled`, the **master switch**; `Percent`, the share of users who get the feature; an `Allow` list of users who always get it (staff, a beta group); and a `Deny` list of users who never do. The decision in `On(name, user)` follows a fixed order. An **unknown flag is off**. A flag with `Enabled` false is off for **everyone**, including the allow list, which makes `Enabled` the **kill switch**: one change disables the feature on the next call. Then the deny list wins, then the allow list, and only then the percentage.',
        'The **zero value is off for everybody**, and that is a deliberate safety property: a flag that someone forgot to configure, a typo in a name, or a store that failed to load all fail **safe**, with the old behaviour. Compare the opposite default, where a missing flag means "on", and a bad configuration push turns an unfinished feature on for everyone. When the flag service itself is unreachable the application should keep serving with the last known values or the safe defaults; a flag lookup must never be able to take the site down, so it should be an in-memory read, refreshed in the background.',
        'A percentage rollout needs a **stable assignment**. Using a random number per request would make a user flicker between old and new checkout on consecutive page loads. Instead each user is hashed together with the flag name into a bucket from 0 to 99 and gets the feature when the bucket is below the percentage. The same user gets the same answer every time. A detail matters here: FNV-1a changes its low bits very little for similar inputs, so the hash is mixed before taking the remainder. We measured the result on 20,000 users: a 1% rollout reached **1.0%**, 10% reached **10.1%**, 50% reached **50.0%** and 90% reached **89.8%**.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/flags/flags.go',
          code: `// On reports whether the feature is on for this user. An unknown flag is off.
func (s *Store) On(name, userID string) bool {
	s.mu.RLock()
	f, ok := s.flags[name]
	s.mu.RUnlock()
	if !ok || !f.Enabled {
		return false // unknown, or the kill switch is thrown
	}
	if f.Deny[userID] {
		return false
	}
	if f.Allow[userID] {
		return true
	}
	return bucket(name, userID) < f.Percent
}

// bucket maps a user to 0..99, the SAME number every time for the same flag and user.
func bucket(flag, user string) int {
	h := fnv.New32a()
	h.Write([]byte(flag))
	h.Write([]byte{0}) // separator, so ("ab","c") and ("a","bc") hash differently
	h.Write([]byte(user))
	x := h.Sum32()
	x ^= x >> 16 // mix the bits before taking a remainder
	x *= 0x45d9f3b
	x ^= x >> 16
	return int(x % 100)
}`,
        },
      ],
    },
    {
      heading: 'Ramps that only grow, and independent flags',
      paragraphs: [
        'Two properties make a ramp trustworthy. It must be **monotonic**: raising the percentage from 10 to 25 must keep every user who had the feature and add more, never reshuffle. With the bucket approach this follows automatically, because a user\'s bucket does not change and the threshold only rises. We tested it: everyone who had the feature at 10% still had it at 25% across 5,000 users. If a ramp reshuffled people, users would see the feature vanish and reappear and the metrics for "the exposed group" would mix different people at each step.',
        'Flags must also be **independent**: two flags at 20% each should overlap in about 4% of users, not 20%. Because the flag name is part of the hash, different flags choose different people, which our test confirms (the overlap landed between 3% and 5% of 20,000 users). Without that, the same unlucky fifth of your users would receive every experiment and every risky release, and your most active users would bear all the risk.',
        'Choose the **unit** you bucket by carefully. A user id keeps a person consistent across devices but needs sign-in. A session or device id works for anonymous visitors but a person on two devices sees both behaviours. For a feature that changes a multi-step flow (checkout), bucket by **user** so the person never switches halfway through. And when you measure, compare the exposed cohort with everyone else over the same period, never with last week, because traffic and behaviour change on their own.',
      ],
      walkthrough: {
        title: 'Rolling out the new checkout, one stage at a time',
        steps: [
          'The new checkout code is deployed with the flag `new-checkout` undefined, so it is off for everyone. Staff are added to the allow list first and use it in production.',
          'The controller raises the flag to **1%**. The cohort is a stable one percent of users; the baseline is everyone else. The controller reads error counts and request counts for each group from the metrics system.',
          'At each step it compares the cohort\'s error rate with the baseline\'s. The cohort at 0.1% against a baseline of 0.1% is healthy, so the controller moves to **10%**, then **50%**, then **100%**, with time between steps to gather enough traffic.',
          'In a second rollout, at 10% the cohort\'s error rate is 0.5% against a baseline of 0.1%, five times worse, with enough errors to be more than noise. The controller **turns the flag off** and logs `ABORT at 10%: cohort error rate 0.50% against baseline 0.10%`.',
          'Within one call nobody has the new checkout. The controller refuses to resume by itself: a person decides whether to fix the code, raise the threshold or abandon the change, and the incident cost one tenth of the users for a few minutes instead of everyone.',
        ],
      },
    },
    {
      heading: 'A canary that aborts itself',
      paragraphs: [
        'A rollout is only as safe as the signal that watches it. The `flags.Controller` automates the decision. It has stages (`1, 10, 50, 100`), a `MaxRatio` (abort if the cohort\'s error rate exceeds the baseline\'s by this factor, here 2), and `MinErrors` (do not abort on fewer than this many errors in the cohort). Each call to `Step` reads the two signals and does one of three things: advance to the next stage, abort and switch the flag off, or report completion. Our test runs four healthy steps to 100% and then a failing run that aborts at 10%, after which `On` returns false for 5,000 sampled users and a later `Step` returns an error instead of resuming.',
        '`MinErrors` guards against noise. A cohort of one request with one failure has a 100% error rate, which is a coincidence, not a signal. The test sends a single error against a tiny cohort and asserts the rollout is **not** aborted. Pick thresholds from your own data: measure the baseline error rate and latency, decide what "meaningfully worse" is (a ratio, or a fixed budget), and require enough traffic that the comparison means something. Use the same signals as your SLOs (error rate, latency percentiles, a business metric such as checkout completion) so a canary abort and a burn-rate alert agree.',
        'Pair flags with the other release tools. **Rolling updates** (the Kubernetes lesson) protect against a version that crashes on start; **flags** protect against a version that runs but behaves badly. **Database changes** must be compatible with both paths while a flag is partway: use expand and contract, so the new code can write the new column while the old path still works, and only drop the old structure after the flag is gone. And **always rehearse the kill switch**: toggle it in a quiet period and check on a dashboard that behaviour changed within seconds, because a switch nobody has tested is not a safety feature.',
      ],
      callout: {
        tone: 'tip',
        title: 'Retire flags like you retire code',
        body: 'When a rollout reaches 100% and stays healthy, delete the flag, the conditional and the old code path in the next change, and note the removal. Names, owners and expiry dates in a flag list (the store can return them sorted for an audit page) keep the list from growing into a maze.',
      },
    },
  ],
  takeaways: [
    'Deploying puts code on servers; releasing exposes a behaviour. A flag separates them so deploys are small, frequent and safe.',
    'A flag is off when unknown or zero-valued, Enabled false is a kill switch that overrides everything, deny beats allow, and the store is a safe concurrent in-memory read.',
    'A percentage rollout hashes user and flag name into a stable bucket: 1, 10, 50 and 90% rollouts reached 1.0, 10.1, 50.0 and 89.8% of 20,000 users.',
    'Raising the percentage only adds users, different flags choose different people (about 4% overlap at 20% each), and bucketing should use the user so flows do not switch midway.',
    'A canary controller steps through stages, compares the cohort to the baseline with a minimum error count, aborts by switching the flag off, and does not resume by itself.',
  ],
  recall: [
    {
      prompt: 'What is the difference between deploying and releasing, and how does a flag help?',
      answer: 'Deploying puts code on servers; releasing makes users see it. A flag ships the code dark and releases it later by configuration, and reverses it the same way.',
    },
    {
      prompt: 'Why is the zero value of a Flag off for everybody?',
      answer: 'A forgotten, mistyped or unloaded flag then fails safe with the old behaviour, instead of switching an unfinished feature on for everyone.',
    },
    {
      prompt: 'Why hash the user together with the flag name?',
      answer: 'The assignment is stable per user, and different flags pick different people, so one group of users does not receive every risky release.',
    },
    {
      prompt: 'Why does the controller require MinErrors before aborting?',
      answer: 'A tiny cohort with one failure has a 100% error rate by coincidence; the minimum count keeps noise from aborting a healthy rollout.',
    },
  ],
  exercises: [
    {
      title: 'Stages that wait for enough traffic',
      prompt:
        'The controller currently advances on every call. Add a `MinRequests` field and make `Step` **hold** (return `"waiting for traffic"` and change nothing) until the cohort has at least that many requests, so a stage is never judged on a handful of users. Test: with `MinRequests` 1000, a cohort of 200 requests holds at the current stage; a cohort of 5000 healthy requests advances; and a failing cohort below `MinRequests` is not aborted.',
      hints: [
        'Check the traffic first, but only after the first stage has been applied (the initial step has no cohort yet).',
        'Return early with the message before touching the store so the percentage stays where it is.',
        'Decide and document whether a bad signal with too little traffic should abort; the safer choice is to wait for more data.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/flags/rollout.go',
          code: `// In Controller: MinRequests float64 // a stage is only judged once its cohort has this much traffic

func (c *Controller) Step(cohort, baseline Signal) (string, error) {
	cur, _ := c.Store.get(c.Flag)
	if !cur.Enabled && c.stage > 0 {
		return "aborted earlier", fmt.Errorf("flags: rollout of %q was aborted; a person must decide what to do next", c.Flag)
	}
	if c.stage > 0 && cohort.Requests < c.MinRequests {
		return "waiting for traffic", nil // too few users to judge: do not advance, do not abort
	}
	// ...the abort check and the advance are unchanged...
	return "", nil
}`,
        },
      ],
      explanation:
        'A stage judged on 200 requests tells you almost nothing. Waiting for traffic trades a slower rollout for decisions backed by data, and it is the same instinct as the error floor that stops one failure aborting everything.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A flags package in your marketplace with an off-by-default store, kill switch, allow and deny lists and a stable percentage rollout, tests that measure the reached share at 1, 10, 50 and 90 percent, prove monotonic ramps and flag independence, and a canary controller tested on a healthy and an aborting release.',
    minutes: 110,
    steps: [
      'Write `Store`, `Flag` and `On` with the precedence unknown, kill switch, deny, allow, percentage; test the zero value and the precedence order.',
      'Write `bucket` with a bit-mixing step; test the reached share at 1, 10, 50 and 90 percent over 20,000 users, stability across 100 calls, a monotonic ramp from 10 to 25, and an overlap of 3 to 5 percent for two 20 percent flags.',
      'Write the `Controller` with stages, `MaxRatio` and `MinErrors`; test four healthy steps, an abort at 10 percent with the flag off for everyone, no resume, and that one failure does not abort.',
      'Add `MinRequests` from the exercise and a `Names` method for an audit page, and write down which of your marketplace features would be release flags and which a kill switch.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A flag is mistyped in the code, so the store has no entry for it. What happens?',
      [
        'The feature is off for everyone, which is the safe default',
        'The feature is on for everyone because nothing disables it',
        'The store crashes the service when it meets an unknown name',
        'The feature is on for exactly half of the users at random',
      ],
      0,
      'An unknown flag is off, so a typo or a missing configuration keeps the old, tested behaviour.',
    ),
    q(
      undefined,
      'A user is on the allow list of a flag whose Enabled field is false. What does On return?',
      [
        'False, because the master switch overrides every other control',
        'True, because the allow list overrides the master switch here',
        'True for the first request and false for every later request',
        'It returns an error that says the flag is in an invalid state',
      ],
      0,
      'Enabled false is the kill switch: it must switch the feature off for everyone, including the allow list.',
    ),
    q(
      undefined,
      'A rollout moves from 10% to 25%. Which statement should hold?',
      [
        'Every user who had the feature at 10% still has it at 25%',
        'A different group of users gets the feature at each stage',
        'Half of the earlier users lose the feature at the next stage',
        'Users get the feature on one request and not on the next',
      ],
      0,
      'A user bucket never changes and the threshold only rises, so a ramp only adds people.',
    ),
    q(
      'Predict the output',
      'Two flags are each set to 20% of users. About what share of users have both?',
      [
        'About 4%, because the two groups are chosen independently',
        'About 20%, because the same users receive every flag here',
        'About 40%, because the two percentages are added together',
        'About 0%, because a user can have at most one flag at once',
      ],
      0,
      'The flag name is part of the hash, so the groups are independent: 20% of 20% is 4%. Hashing only the user would give 20%.',
      `s.Set(Flag{Name: "a", Enabled: true, Percent: 20})
s.Set(Flag{Name: "b", Enabled: true, Percent: 20})
both := 0
for _, u := range users(20000) {
	if s.On("a", u) && s.On("b", u) {
		both++
	}
}`,
    ),
    q(
      undefined,
      'A cohort of 1 user has 1 error, a 100% error rate. What should a good canary controller do?',
      [
        'Not abort, because too few errors are noise rather than a signal',
        'Abort at once, because a 100% error rate is far above baseline',
        'Move on to the next stage, because the cohort was too small',
        'Delete the flag so the experiment cannot be repeated by mistake',
      ],
      0,
      'A minimum error count (and traffic) stops coincidence from aborting a healthy rollout.',
    ),
    q(
      undefined,
      'Which is the best use of a long-lived kill switch?',
      [
        'Disabling an expensive or risky capability during an incident',
        'Showing a new button to ten percent of users for a week',
        'Choosing which colour the checkout button should be this year',
        'Recording which users have already been shown the new design',
      ],
      0,
      'Kill switches are permanent, rehearsed controls to disable a capability fast. Rollout flags are short-lived and should be deleted afterwards.',
    ),
  ],
};
