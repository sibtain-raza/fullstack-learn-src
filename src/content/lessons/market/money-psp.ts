import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const moneyPsp: LessonSource = {
  id: 'mk-money-psp',
  title: 'Taking money: exact amounts, the payment provider and the unknown outcome',
  level: 'Advanced',
  summary:
    'Represent money so that no cent is ever lost, call a payment provider with an idempotency key and a hard timeout, and learn the most important distinction in payments: a declined charge, a successful charge and a charge whose outcome you do not know are three different things.',
  objectives: [
    'Represent and split money as integer minor units with rounding rules and overflow guards',
    'Write a provider client with a timeout, an idempotency key and typed errors',
    'Distinguish declined, succeeded and unknown outcomes and say what to do in each',
    'Resolve an unknown outcome by asking the provider with the same key, never by assuming',
  ],
  sections: [
    {
      heading: 'Money is not a float',
      paragraphs: [
        'Binary floating point cannot represent most decimal fractions exactly. The number 0.10 is stored as an approximation, and the approximations drift when you add them. The test in the repository adds ten times `0.10` as a `float64` and gets a result that is **not equal to 1.0**; adding ten times 10 cents as integers gives exactly 100. In a shop that difference is a rounding error in someone\'s invoice, and across a million orders it is a reconciliation problem that accounting will find before you do.',
        'The rule is to store and compute money as **integers of the smallest currency unit** (cents for dollars and euros), together with the **currency code**. The `money.Money` type holds `Cents int64` and `Currency string`. Adding two amounts first checks that the currencies match (adding dollars to euros is a bug, not a number) and checks for **overflow**, because an `int64` that wraps around silently turns a huge amount into a negative one. Multiplying by a quantity is guarded the same way.',
        'Not every currency has two decimal places. The Japanese yen has none and the Kuwaiti dinar has three, so formatting must look up the exponent for the currency rather than assuming a hundred. Storing the integer unit keeps arithmetic exact, and formatting is only for display. Never parse a user\'s typed amount with floating point either: parse the digits as a decimal string into integer cents.',
      ],
    },
    {
      heading: 'Splitting and percentages without losing a cent',
      paragraphs: [
        'Two operations hide most of the traps. **Splitting** an amount (dividing 1.00 among three sellers) cannot give each exactly one third. If you compute `100 / 3 = 33` three times you pay out 99 cents and one cent has vanished. The correct approach is **allocation by largest remainder**: give each part its integer share, then hand the leftover cents out one at a time, starting with the first part. One dollar three ways becomes 34, 33 and 33, and the parts **always add up to the whole**. The test proves this as a property: for every amount from 0 to 499 cents and several ratio sets, the sum of the parts equals the original.',
        '**Percentages** (tax, a marketplace commission) need a stated **rounding rule**. Computing 2.5% of 9.99 gives 24.975 cents, and you must decide whether that is 24 or 25. `Percent` takes **basis points** (1 bp is one hundredth of a percent, so 2.5% is 250) and rounds half away from zero, so the result is 25. Pick one rule, document it, and apply it everywhere, because auditors care about consistency more than about which rule you chose. Also decide **where** to round: round each line and sum the lines, or sum and then round, because the totals differ by a few cents and your invoice and your ledger must agree.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/money/money.go',
          code: `// Allocate splits m by the given ratios so that the parts ALWAYS add up to m: the leftover cents go,
// one each, to the first parts. Splitting 1.00 three ways gives 0.34, 0.33 and 0.33, not 0.99.
func (m Money) Allocate(ratios ...int64) ([]Money, error) {
	var total int64
	for _, r := range ratios {
		if r < 0 {
			return nil, errors.New("money: negative ratio")
		}
		total += r
	}
	if total == 0 {
		return nil, errors.New("money: ratios sum to zero")
	}
	parts := make([]Money, len(ratios))
	var assigned int64
	for i, r := range ratios {
		parts[i] = Money{m.Cents * r / total, m.Currency}
		assigned += parts[i].Cents
	}
	for i := 0; assigned < m.Cents; i = (i + 1) % len(parts) {
		parts[i].Cents++
		assigned++
	}
	return parts, nil
}`,
        },
      ],
    },
    {
      heading: 'Calling the provider: three outcomes, not two',
      paragraphs: [
        'You almost never move card data yourself. A **payment service provider** (PSP, such as Stripe or Adyen) holds the card details and exposes an API: you send an amount, a currency and a token that represents the card, and it answers. The marketplace client, `payments.PSP`, does three things that matter. It sends an **`Idempotency-Key`** so a repeated request cannot charge twice. It uses an `http.Client` with a **hard timeout**, because the zero value of `http.Client` waits forever and a slow provider would hold your goroutines (and your database connections) hostage. And it returns **typed errors** that separate outcomes.',
        'Here is the crucial point. A payment call has **three** outcomes, not two. **Success**: the provider says it charged. **Declined**: the provider says no (insufficient funds, a stolen card), nothing was charged, and you can tell the buyer. **Unknown**: you got no answer, because the request timed out, the connection reset, or the provider returned a 500. In the unknown case the charge **may or may not have happened**. The client returns `ErrUnknown` for it, and the code must never treat it as a decline, because cancelling the order and letting the buyer try again would charge them twice.',
        'The test `TestTimeoutIsUnknownNotFailureAndLookupResolvesIt` makes this concrete. The provider stub performs the charge, then answers after the client\'s 100 ms timeout. The client sees only a timeout, and returns `ErrUnknown`. Yet the charge **succeeded**. The way out is to **ask**: `Lookup(ctx, key)` queries the provider for the charge made with our idempotency key and finds it. And retrying `Charge` with the **same key** is safe: the provider recognises it and returns the original result, so the stub still shows exactly one charge.',
      ],
      walkthrough: {
        title: 'A charge whose response is lost',
        steps: [
          'The service calls `PSP.Charge(ctx, "pay-slow", 50.00 USD, token)`. The client sends the request with `Idempotency-Key: pay-slow` and a 100 ms timeout.',
          'The provider processes the charge successfully and records it under the key `pay-slow`, but is slow to answer.',
          'At 100 ms the client gives up. `http.Client.Do` returns a timeout error, which the client wraps as `ErrUnknown`. Nothing in this error says whether money moved.',
          'The caller does **not** cancel the order. It leaves the payment in a `processing` state, returns 202 to the buyer, and will find out later.',
          'Later, `Lookup(ctx, "pay-slow")` asks the provider "what happened to the charge with this key?". The answer is `succeeded`, and the payment and order are completed. A repeat `Charge` with the same key would also have returned that same charge.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Never assume on a timeout',
        body: 'A timeout is the absence of information. Treating it as success ships goods you were not paid for; treating it as failure charges the buyer twice when they retry. The only correct responses are to record "processing" and to resolve it by asking the provider, which the next two lessons build.',
      },
    },
  ],
  takeaways: [
    'Store money as integer minor units plus a currency, guard against overflow and mixed currencies, and never use floats.',
    'Allocate by largest remainder so a split always adds up, and give percentages a stated rounding rule in basis points.',
    'A provider client needs an idempotency key, a hard timeout and typed errors; the zero http.Client has no timeout.',
    'A charge has three outcomes: success, declined, and unknown; an unknown outcome is not a failure.',
    'Resolve unknown by looking up the charge with the same key, and retry only with that same key.',
  ],
  recall: [
    {
      prompt: 'Why can money not be a float64?',
      answer: 'Binary floats cannot represent most decimal fractions exactly, so sums drift (ten times 0.10 is not 1.0). Integer cents are exact.',
    },
    {
      prompt: 'How does largest-remainder allocation split 1.00 three ways?',
      answer: 'Each part gets its integer share (33), then the leftover cent goes to the first part, giving 34, 33, 33, which always sum to the whole.',
    },
    {
      prompt: 'What are the three outcomes of a charge call?',
      answer: 'Succeeded, declined (provider said no, nothing charged), and unknown (timeout or 5xx: it may or may not have happened).',
    },
    {
      prompt: 'How do you resolve an unknown outcome?',
      answer: 'Ask the provider with the same idempotency key (a lookup), or retry the charge with that same key; never assume success or failure.',
    },
  ],
  exercises: [
    {
      title: 'A marketplace commission split',
      prompt:
        'An order total of 99.99 USD must be split between the seller and the marketplace, with the marketplace keeping a **10% commission** (1000 basis points) rounded half away from zero, and the seller receiving the rest. Write `Commission(total Money, bps int64) (seller, platform Money)` and a **property test** that for every total from 0 to 10,000 cents and bps in {0, 250, 1000, 2900}, seller plus platform equals the total exactly and neither is negative.',
      hints: [
        'Compute the platform share with `total.Percent(bps)` and the seller share as `total - platform`, so the two always add up by construction.',
        'Loop over the amounts and the bps values in the test; the property must hold for all of them.',
        'Think about 99.99 at 1000 bps: 9.999 rounds to 10.00, so the seller gets 89.99.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/money/commission.go',
          code: `// Commission splits total into the seller's share and the platform's commission.
// The seller gets whatever is left, so the two parts always add up to the total.
func Commission(total Money, bps int64) (seller, platform Money) {
	platform = total.Percent(bps)
	seller = Money{Cents: total.Cents - platform.Cents, Currency: total.Currency}
	return seller, platform
}`,
        },
        {
          lang: 'go',
          file: 'internal/money/commission_test.go',
          code: `func TestCommissionAlwaysAddsUp(t *testing.T) {
	for cents := int64(0); cents <= 10000; cents++ {
		for _, bps := range []int64{0, 250, 1000, 2900} {
			seller, platform := Commission(New(cents, "USD"), bps)
			if seller.Cents+platform.Cents != cents || seller.Cents < 0 || platform.Cents < 0 {
				t.Fatalf("%d at %d bps: seller %d + platform %d", cents, bps, seller.Cents, platform.Cents)
			}
		}
	}
	seller, platform := Commission(New(9999, "USD"), 1000)
	if platform.Cents != 1000 || seller.Cents != 8999 {
		t.Fatalf("99.99 at 10%%: seller %d, platform %d", seller.Cents, platform.Cents)
	}
}`,
        },
      ],
      explanation:
        'Computing one part and defining the other as the remainder makes the sum correct by construction, so rounding can never create or destroy a cent. The property test checks it across thousands of inputs instead of a few examples.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A money package and a provider client in your marketplace with tests for float drift, allocation, rounding, overflow, decline, idempotent repeat and a timeout that is reported as unknown and resolved by lookup.',
    minutes: 90,
    steps: [
      'Write `Money` with `Add`, `Times`, `Percent` and `Allocate`, and the property test that allocation always sums to the whole for amounts 0 to 499.',
      'Write the `PSP` client with an idempotency header, a 100 ms test timeout and the three outcomes as `nil`, `ErrDeclined` and `ErrUnknown`.',
      'Build a small provider stub (`httptest`) that deduplicates by key, can decline, and can answer after the client timeout; test each behaviour.',
      'Add `Lookup` and prove: a timed-out charge returns `ErrUnknown`, `Lookup` finds it succeeded, and a repeat with the same key still leaves exactly one charge.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Ten additions of 0.10 as float64 do not equal 1.0. What is the right representation for money?',
      [
        'float32, because it has fewer digits to round away',
        'Integer minor units such as cents, plus a currency code',
        'A string such as "0.10" that is concatenated for sums',
        'float64 rounded to two places after every single addition',
      ],
      1,
      'Integers are exact. Rounding floats after each step still accumulates representation error.',
    ),
    q(
      undefined,
      'You split 1.00 between three sellers. Which result is correct?',
      [
        '0.33, 0.33 and 0.33, with the missing cent kept as profit',
        '0.34, 0.33 and 0.33, so the parts add up to the whole',
        '0.33, 0.33 and 0.34, but only if the order is random',
        '0.32, 0.34 and 0.34, rounding each one to the nearest',
      ],
      1,
      'Largest-remainder allocation hands the leftover cent to the first part, so the parts always sum to 1.00.',
    ),
    q(
      undefined,
      'The provider call times out. What should the service do with the order?',
      [
        'Cancel it and let the buyer try again immediately',
        'Mark it paid, because most calls succeed in the end',
        'Leave it pending, mark the payment processing, and resolve later',
        'Delete the payment row so the attempt is forgotten fully',
      ],
      2,
      'A timeout is not a decline. Cancelling risks a double charge on retry; assuming success risks shipping unpaid goods.',
    ),
    q(
      'Spot the bug',
      'What is wrong with how this client handles errors?',
      [
        'It does not send the idempotency key with the request at all',
        'It treats every error, including timeouts, as a declined card',
        'It decodes the response body even when the status is an error',
        'It uses the context from the request rather than a new one',
      ],
      1,
      'A transport error or 5xx means the outcome is unknown, not declined. Reporting a decline cancels the order while the charge may have succeeded.',
      `res, err := client.Do(req)
if err != nil {
	return PSPCharge{}, ErrDeclined // network error: treat as declined
}
if res.StatusCode != http.StatusOK {
	return PSPCharge{}, ErrDeclined
}`,
    ),
    q(
      undefined,
      'Why does the provider client set http.Client{Timeout: ...}?',
      [
        'The zero client waits forever and would hold resources hostage',
        'Timeouts make the provider process charges faster than usual',
        'TLS handshakes fail without an explicit client timeout value',
        'Go forbids calling HTTP APIs from a request without a timeout',
      ],
      0,
      'A slow provider with no client timeout ties up goroutines and database connections until it answers, which can take the whole service down.',
    ),
    q(
      undefined,
      'A retry of a timed-out charge reuses the same Idempotency-Key. What does the provider do?',
      [
        'It charges again because every request is a new payment',
        'It rejects the request with 422 because the key is in use',
        'It returns the original charge instead of creating another',
        'It refunds the first charge and then creates a new charge',
      ],
      2,
      'The key identifies one intended charge, so the provider replays the stored result. That is what makes the retry safe.',
    ),
  ],
};
