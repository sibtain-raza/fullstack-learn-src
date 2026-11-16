import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const dsaArraysBank: LessonSource = {
  id: 'practice-dsa-arrays',
  title: 'Practice set 4: arrays, strings and hashing',
  level: 'Advanced',
  summary:
    'The array and string patterns that algorithm rounds are built on (hash map lookup, grouping by key, sliding window, running best, sort and scan, prefix and suffix products), with six solved problems and a complexity cheat sheet.',
  objectives: [
    'Recognise which pattern a problem needs: hash map, two pointers, sliding window, sort and scan, or prefix computation',
    'Solve six standard problems in JavaScript and state time and space complexity for each',
    'Avoid JavaScript-specific traps: default sort order, holes, object keys versus Map, and copying versus mutating',
  ],
  sections: [
    {
      heading: 'Why a frontend candidate still needs this',
      paragraphs: [
        'Many frontend loops include one round that looks like a general software interview: an array or string problem, about thirty minutes, solved in JavaScript. It is not the centre of the job, but it is a **filter** that companies apply to everyone, and it is also the part of preparation that rewards practice most. The good news is that the field is small. A few **patterns** cover most of the questions, and recognising the pattern is more valuable than memorising any single problem.',
        'Learn the patterns by the signals that point to them. **"Find a pair or a previously seen value"** means a hash map: store what you have seen and look up what you need in constant time, which turns a quadratic double loop into one pass. **"Group items that share a property"** means a map from a canonical key to a list. **"Longest or shortest contiguous run with a property"** means a sliding window with two indexes that move forward. **"Best value ending here"** means a running best (dynamic programming in its simplest form). **"Overlapping ranges"** means sort first, then scan once. **"Everything except me"** means prefix and suffix computations.',
        'Work every problem with the same routine. **Restate** it and give a tiny example. Ask about the **input limits and edge cases** (empty, one element, duplicates, negatives). State the **brute force** and its cost, even if you will not code it, because it frames the improvement. Then find the pattern, implement, **trace an example by hand**, and finish with the complexity. Interviewers care about that sequence at least as much as the final code, and a candidate who reaches a correct slow answer and then improves it scores higher than one who guesses an optimal trick and cannot explain it.',
        'Keep a small **complexity cheat sheet** in your head. A single loop is linear. Nested loops over the same input are quadratic. Sorting is `n log n`. A hash map lookup or insert is constant on average. Binary search is `log n`. Building a string by repeated concatenation in a loop is fine in modern engines, but repeated `shift` on a large array and `includes` inside a loop both hide a linear cost per step. State space too: a map of seen values is linear extra space, two indexes are constant.',
        'JavaScript has its own traps. `Array.prototype.sort` without a comparator sorts **as strings**, so `[10, 9, 1].sort()` gives `[1, 10, 9]`; always pass `(a, b) => a - b` for numbers. `sort` also **mutates**, so copy first if the input must stay intact. A plain object coerces keys to strings, so use a `Map` when keys are numbers or objects. Array **holes** and `NaN` behave oddly in `includes`, `indexOf` and equality. And remember that `slice` copies but nested items are still shared.',
      ],
      walkthrough: {
        title: 'From brute force to sliding window',
        steps: [
          'Problem: the length of the longest substring without repeating characters in "abcabcbb". Answer: 3 ("abc").',
          'Brute force: check every substring for duplicates, which is cubic, or cleverly quadratic with a set per start index. Say it and its cost aloud, then move on.',
          'Signal: "longest contiguous run with a property" points to a sliding window. Keep `start` and `end` indexes, where the window `[start, end]` never contains a repeat.',
          'As `end` advances, if the new character was last seen at or after `start`, move `start` just past that earlier position. Record each character\'s last index in a Map.',
          'Trace "abba": end 0 and 1 give length 2; at end 2 the character "b" was seen at 1, so start becomes 2; at end 3 "a" was seen at 0, which is before start, so start stays at 2 and the length is 2. That case catches a common bug of moving start backwards.',
          'Each index moves forward once, so the time is linear and the extra space is bounded by the alphabet. Mention that a Set with a while loop is an equally valid version.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Sort without a comparator is lexicographic',
        body: '`[10, 9, 1].sort()` returns `[1, 10, 9]` because elements are compared as strings. Always pass `(a, b) => a - b` for numbers, and copy the array first if you must not mutate it.',
      },
    },
    {
      heading: 'A weekly practice rhythm',
      paragraphs: [
        'Plan your practice by pattern, not by random problem. Spend a week on each pattern: three easy problems to learn the shape, three medium problems to stretch it, and one problem you fail on purpose to find the edge. Write down the signal that should have told you the pattern, in your own words, because recognising the signal quickly is the skill that transfers to unseen questions. Mix timed sessions with untimed ones: timed sessions train performance, untimed ones train understanding.',
        'After each session, spend five minutes on a review note: the pattern, the key insight in one sentence, the edge case you nearly missed and the complexity. Reread those notes the night before an interview instead of rereading solutions. Most candidates fail not because they never saw the idea, but because they forgot the one detail, such as the start index in a sliding window, that made it correct.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'This lesson is a primer on the patterns. For problem volume, use the [takeuforward dashboard](https://takeuforward.org/dashboard) as your main problem board and tag each problem you solve there with the pattern from this lesson. You can also practise on the free [Blind 75 list](https://www.techinterviewhandbook.org/grind75/) (a well-known curated set), the [front end interview handbook](https://www.frontendinterviewhandbook.com/) and [javascript.info on arrays](https://javascript.info/array-methods). Do ten problems per pattern, timed, and redo the ones you could not solve after two days.',
      ],
    },
  ],
  takeaways: [
    'A few patterns cover most array and string questions: hash map, grouping, sliding window, running best, sort and scan, prefix products.',
    'Recognise the signal in the problem statement, then pick the pattern.',
    'Work a routine: restate, edge cases, brute force, pattern, trace, complexity.',
    'A hash map turns a pair search from quadratic to linear.',
    'Sort numbers with a comparator and copy before sorting if you must not mutate.',
    'Use Map for non-string keys, and say time and space complexity every time.',
  ],
  recall: [
    {
      prompt: 'Which signal points to a hash map?',
      answer: 'Needing a pair or a previously seen value, which one pass with constant-time lookup can find.',
    },
    {
      prompt: 'What does `[10, 9, 1].sort()` return and why?',
      answer: 'It returns [1, 10, 9] because the default sort compares elements as strings; use a numeric comparator.',
    },
    {
      prompt: 'When do you use a sliding window?',
      answer: 'For the longest or shortest contiguous run with a property, moving two indexes forward so that each moves once.',
    },
    {
      prompt: 'What is the first step for overlapping interval problems?',
      answer: 'Sort the intervals by start, then scan once merging with the last interval.',
    },
  ],
  exercises: [
    {
      title: '1. Two sum',
      prompt:
        'Given an array of numbers and a target, return the indices of two different elements that add to the target, or `null`. Example: `[2, 7, 11, 15]`, target 9 gives `[0, 1]`. Aim for linear time.',
      starter: {
        lang: 'ts',
        file: 'twoSum.ts',
        code: `export function twoSum(nums: number[], target: number): [number, number] | null {
  // your code
}`,
      },
      hints: [
        'For each number, what other number would complete the pair?',
        'Store values you have already passed in a Map from value to index.',
        'Look up the complement before storing the current value, so an element is not paired with itself.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'twoSum.ts',
          code: `export function twoSum(nums: number[], target: number): [number, number] | null {
  const seen = new Map<number, number>();            // value -> index
  for (let i = 0; i < nums.length; i++) {
    const j = seen.get(target - nums[i]);
    if (j !== undefined) return [j, i];
    seen.set(nums[i], i);                            // stored after the lookup: no self-pairing
  }
  return null;
}`,
        },
      ],
      explanation:
        'One pass with constant-time lookups gives O(n) time and O(n) space, against O(n squared) for the double loop. Looking up before storing prevents pairing an element with itself, and a Map handles duplicate values like [3, 3] correctly.',
    },
    {
      title: '2. Group anagrams',
      prompt:
        'Group words that are anagrams of each other. Example: `["eat","tea","tan","ate","nat","bat"]` gives `[["eat","tea","ate"],["tan","nat"],["bat"]]` (group order does not matter).',
      starter: {
        lang: 'ts',
        file: 'groupAnagrams.ts',
        code: `export function groupAnagrams(words: string[]): string[][] {
  // your code
}`,
      },
      hints: [
        'Anagrams become identical when their letters are sorted.',
        'Use the sorted letters as the key of a Map.',
        'Collect words into the list for their key.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'groupAnagrams.ts',
          code: `export function groupAnagrams(words: string[]): string[][] {
  const groups = new Map<string, string[]>();
  for (const word of words) {
    const key = [...word].sort().join('');            // canonical form shared by all anagrams
    const group = groups.get(key);
    if (group) group.push(word);
    else groups.set(key, [word]);
  }
  return [...groups.values()];
}`,
        },
      ],
      explanation:
        'A canonical key turns "same letters" into "same key". Time is O(n k log k) for n words of length k, and a letter-count key brings it to O(n k). Say both and the trade-off.',
    },
    {
      title: '3. Longest substring without repeats',
      prompt:
        'Return the length of the longest substring of `s` without repeating characters. `"abcabcbb"` gives 3, `"bbbbb"` gives 1, `"abba"` gives 2, `""` gives 0.',
      starter: {
        lang: 'ts',
        file: 'longestUnique.ts',
        code: `export function longestUniqueSubstring(s: string): number {
  // your code
}`,
      },
      hints: [
        'Keep a window [start, end] that never contains a repeat.',
        'Remember the last index of each character.',
        'Move start forward only if the earlier occurrence is inside the window.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'longestUnique.ts',
          code: `export function longestUniqueSubstring(s: string): number {
  const lastSeen = new Map<string, number>();
  let start = 0;
  let best = 0;
  for (let end = 0; end < s.length; end++) {
    const previous = lastSeen.get(s[end]);
    if (previous !== undefined && previous >= start) start = previous + 1;   // never move start backwards
    lastSeen.set(s[end], end);
    best = Math.max(best, end - start + 1);
  }
  return best;
}`,
        },
      ],
      explanation:
        'Each index moves forward once, so time is O(n) with O(alphabet) space. The check previous >= start is the detail that makes "abba" correct. Note that `s[end]` works per UTF-16 unit, so say how you would handle emoji.',
    },
    {
      title: '4. Maximum subarray',
      prompt:
        'Return the largest sum of a contiguous subarray. `[-2,1,-3,4,-1,2,1,-5,4]` gives 6 (the subarray `[4,-1,2,1]`). Throw for an empty array. Aim for linear time.',
      starter: {
        lang: 'ts',
        file: 'maxSubArray.ts',
        code: `export function maxSubArray(nums: number[]): number {
  // your code
}`,
      },
      hints: [
        'At each element, the best sum ending here is either the element alone or the element plus the best ending at the previous one.',
        'Track the best seen overall separately.',
        'Start both values from the first element, not from zero, so all-negative input works.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'maxSubArray.ts',
          code: `export function maxSubArray(nums: number[]): number {
  if (nums.length === 0) throw new RangeError('empty input');
  let current = nums[0];                              // best sum of a subarray ending at this index
  let best = nums[0];
  for (let i = 1; i < nums.length; i++) {
    current = Math.max(nums[i], current + nums[i]);   // extend the run, or start again here
    best = Math.max(best, current);
  }
  return best;
}`,
        },
      ],
      explanation:
        'This is Kadane\'s algorithm: a running best that restarts when extending would hurt. O(n) time and O(1) space. Starting from the first element handles all-negative arrays, where the answer is the largest single element.',
    },
    {
      title: '5. Merge intervals',
      prompt:
        'Merge all overlapping intervals. `[[1,3],[2,6],[8,10],[15,18]]` gives `[[1,6],[8,10],[15,18]]`. Intervals that touch (`[1,4],[4,5]`) count as overlapping. Do not mutate the input.',
      starter: {
        lang: 'ts',
        file: 'mergeIntervals.ts',
        code: `export function mergeIntervals(intervals: [number, number][]): [number, number][] {
  // your code
}`,
      },
      hints: [
        'Sort by the start of each interval first.',
        'Compare each interval with the last merged one.',
        'Copy the intervals so that you do not modify the caller\'s arrays.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'mergeIntervals.ts',
          code: `export function mergeIntervals(intervals: [number, number][]): [number, number][] {
  const sorted = intervals.map(([a, b]) => [a, b] as [number, number]).sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  for (const [start, end] of sorted) {
    const last = out[out.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);   // overlap or touch: extend
    else out.push([start, end]);
  }
  return out;
}`,
        },
      ],
      explanation:
        'Sorting by start means a single scan can only overlap the most recent merged interval. Time is O(n log n) from the sort and space is O(n). Copying each pair avoids mutating the input when the last interval is extended.',
    },
    {
      title: '6. Product except self',
      prompt:
        'Return an array where each element is the product of all other elements, without using division. `[1,2,3,4]` gives `[24,12,8,6]`. Aim for linear time and constant extra space beyond the output.',
      starter: {
        lang: 'ts',
        file: 'productExceptSelf.ts',
        code: `export function productExceptSelf(nums: number[]): number[] {
  // your code
}`,
      },
      hints: [
        'The answer at i is (product of everything left of i) times (product of everything right of i).',
        'Fill the output with prefix products in a forward pass.',
        'Multiply in suffix products in a backward pass using one running variable.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'productExceptSelf.ts',
          code: `export function productExceptSelf(nums: number[]): number[] {
  const out = new Array<number>(nums.length).fill(1);
  let prefix = 1;
  for (let i = 0; i < nums.length; i++) {
    out[i] = prefix;                                  // product of everything to the left
    prefix *= nums[i];
  }
  let suffix = 1;
  for (let i = nums.length - 1; i >= 0; i--) {
    out[i] *= suffix;                                 // times everything to the right
    suffix *= nums[i];
  }
  return out;
}`,
        },
      ],
      explanation:
        'Two passes with running products avoid division, so zeros are handled correctly. Time is O(n) and extra space is O(1) besides the output. The same prefix idea underlies range-sum queries.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'Thirty array and string problems solved across the six patterns, each with tests, a stated complexity and a spoken explanation recorded once.',
    minutes: 360,
    steps: [
      'Solve the six problems above from a blank file with a 25 minute timer each. Write the brute force in a comment first, then the improved version.',
      'Write at least four tests per problem, including empty input, a single element, duplicates and a case that breaks the naive approach.',
      'Pick five more problems for each pattern from a curated list. Solve them timed, and log the pattern you recognised and how long it took to see it.',
      'Record yourself explaining two solutions aloud (idea, trace, complexity). Two days later redo the three you found hardest.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What does a hash map change in the two-sum problem?',
      [
        'Quadratic search becomes one pass',
        'It sorts the input by value first',
        'It removes the need to check indexes',
        'It lets the answer use the same item twice',
      ],
      0,
      'Storing seen values gives constant-time lookup of the complement, so a single pass replaces the double loop.',
    ),
    q(
      undefined,
      'What does `[10, 9, 1].sort()` return?',
      [
        '[1, 10, 9]',
        '[1, 9, 10]',
        '[10, 9, 1]',
        '[9, 10, 1]',
      ],
      0,
      'Without a comparator, elements are compared as strings, so "10" sorts before "9". Pass (a, b) => a - b for numbers.',
    ),
    q(
      'Spot the bug',
      'For "abba" this returns 3 instead of 2. What is wrong?',
      [
        'Start can move backwards',
        'The map stores the last index',
        'Best is updated every step',
        'The loop runs to s.length',
      ],
      0,
      'An earlier occurrence before the window start must not pull start backwards. Take the larger of the old start and previous + 1.',
      `for (let end = 0; end < s.length; end++) {\n  const previous = lastSeen.get(s[end]);\n  if (previous !== undefined) start = previous + 1;\n  lastSeen.set(s[end], end);\n  best = Math.max(best, end - start + 1);\n}`,
    ),
    q(
      undefined,
      'Why does the maximum-subarray solution start from the first element, not zero?',
      [
        'An all-negative array needs a negative answer',
        'Zero is not allowed as a number in arrays',
        'Starting at zero makes it run slower',
        'The first element is always the maximum',
      ],
      0,
      'Starting from zero would return 0 for an array of negatives, but a subarray must contain at least one element, so the best is the largest single value.',
    ),
    q(
      'Which is better',
      'Which first step is correct for merging overlapping intervals?',
      [
        'Sort by start',
        'Sort by end descending',
        'Use a Set of all numbers',
        'Compare every pair directly',
      ],
      0,
      'After sorting by start, a single scan only needs to compare each interval with the last merged one.',
    ),
    q(
      undefined,
      'What is the time complexity of the sort-based interval merge?',
      [
        'O(n log n)',
        'O(n)',
        'O(n squared)',
        'O(log n)',
      ],
      0,
      'The scan is linear but the sort dominates at n log n.',
    ),
  ],
};
