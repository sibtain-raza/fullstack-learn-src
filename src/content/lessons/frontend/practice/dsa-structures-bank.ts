import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const dsaStructuresBank: LessonSource = {
  id: 'practice-dsa-structures',
  title: 'Practice set 5: stacks, search, trees, recursion and dynamic programming',
  level: 'Advanced',
  summary:
    'The second half of the algorithm toolkit: stacks for matching, binary search and its boundary variant, level-order traversal of trees (including the DOM), backtracking for subsets, and the first steps of dynamic programming, with six solved problems.',
  objectives: [
    'Use a stack for nesting problems, binary search for sorted data and breadth-first traversal for levels',
    'Write a backtracking solution with a clear choose, explore and undo structure',
    'Solve beginner dynamic programming problems by naming the state and the recurrence',
  ],
  sections: [
    {
      heading: 'The remaining patterns',
      paragraphs: [
        'The first set covered arrays and strings. This one adds the structures that make a candidate look well rounded. A **stack** (last in, first out) models anything nested: matching brackets, undo history, the call stack, parsing expressions and the order of DOM ancestors. **Binary search** repeatedly halves a sorted range and runs in logarithmic time, and it appears in disguise whenever you can ask a yes or no question that flips from no to yes at some point. **Trees** are everywhere in frontend work, because the DOM, the component tree and a JSON document are all trees, so traversal questions feel natural.',
        'Two traversal orders matter. **Depth-first** goes down one branch fully before the next, naturally with recursion or an explicit stack, and suits "visit every node" and "find a path". **Breadth-first** visits level by level with a queue (or, in JavaScript, by building each next level from the previous one), and suits "shortest path in steps" and "group by depth". Know the cost of each: both are linear in the number of nodes, depth-first uses space proportional to the depth and breadth-first proportional to the widest level. Recursion on a very deep tree can overflow the stack, and saying so, with the iterative alternative, is a good follow-up.',
        '**Backtracking** builds a solution one choice at a time and undoes the choice when it leads nowhere: subsets, permutations, combinations and puzzles like n-queens. The structure is always the same three steps, **choose, explore, undo**, and the code shows it as push, recurse, pop. The cost is exponential, so the interviewer wants to see correct structure and a stated complexity (subsets of n items is two to the n), not cleverness.',
        '**Dynamic programming** (DP) sounds frightening but starts simply. If a problem has **overlapping subproblems** (the same smaller question is asked many times) and **optimal substructure** (the best answer uses best answers to smaller questions), you can store answers in a table instead of recomputing. The method has four steps: define the **state** (what the table index means), write the **recurrence** (how a state depends on smaller ones), set the **base cases**, and decide the **order** of filling. Say these four steps aloud and you will have done most of what the interviewer wants, even before the code is finished.',
        'A last piece of advice for all of these: **trace a tiny example by hand** before coding and again after, and **test the empty and single-element cases**. Off-by-one errors in binary search boundaries and in DP base cases are the most common ways to lose a correct idea.',
      ],
      walkthrough: {
        title: 'Deriving coin change from the recurrence',
        steps: [
          'Problem: given coin values and an amount, return the fewest coins that make the amount, or -1 if impossible. Coins [1, 2, 5], amount 11 gives 3 (5 + 5 + 1).',
          'Greedy (always take the largest coin) fails for coins like [1, 3, 4] and amount 6, where 3 + 3 is better than 4 + 1 + 1. That is the cue that you need a systematic method.',
          'State: `dp[a]` is the fewest coins to make amount `a`. Base: `dp[0] = 0`, and every other amount starts as Infinity, meaning not reachable yet.',
          'Recurrence: `dp[a] = min over coins c <= a of dp[a - c] + 1`. The last coin used is some `c`, and the rest is an optimal answer for `a - c`.',
          'Order: fill amounts from 1 up to the target, because each depends only on smaller amounts that are already filled.',
          'Answer is `dp[amount]`, or -1 if it is still Infinity. Time is amount times the number of coins and space is the amount. Mention the top-down version with memoisation as an equivalent alternative.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Say the four DP steps aloud',
        body: 'State, recurrence, base cases, order of filling. Naming them shows a method, and a partial solution with a correct recurrence earns more credit than silent code that nearly works.',
      },
    },
    {
      heading: 'A weekly practice rhythm',
      paragraphs: [
        'Structure your preparation around the **follow-up questions**, since each problem here has a natural ladder. After the bracket checker comes "return the index of the first mismatch", then "support quotes and escapes". After binary search comes "search in a rotated array" and "find the first bad version". After level order comes "zigzag order" and "right side view". After subsets come permutations and combinations with duplicates. After coin change come "count the ways" and "longest increasing subsequence". Knowing the ladder lets you answer "what if" questions calmly, because you have seen the next rung.',
        'Also practise **choosing between recursion and iteration**. Recursion is clearer for trees and backtracking, but each call uses stack space and a deep input can overflow it, so be ready to convert to an explicit stack. Iteration is safer for deep inputs and often faster. Say which you chose and why, and mention memoisation whenever a recursive solution repeats the same subproblem: it is the one sentence that connects naive recursion to dynamic programming.',
        'Finally, time yourself honestly. Interview problems are designed to be solved in about twenty to thirty minutes including discussion. If you are still stuck after ten minutes on a practice problem, read the first hint only, then continue, and record that you needed it. A log of problems where you needed a hint is the most useful study list you can have.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'This lesson is a primer on the patterns. Work the stack, binary search, tree, recursion and DP sections of your [takeuforward dashboard](https://takeuforward.org/dashboard) for volume, and write the four DP steps for every DP problem you solve there. Continue with the [Grind 75 plan](https://www.techinterviewhandbook.org/grind75/), the [front end interview handbook](https://www.frontendinterviewhandbook.com/) and [javascript.info on recursion](https://javascript.info/recursion). For DP, redo the same few problems in top-down and bottom-up forms until the state definition feels natural.',
      ],
    },
  ],
  takeaways: [
    'Use a stack for nesting, binary search for sorted data or monotone yes/no questions, and breadth-first for levels.',
    'Depth-first uses space proportional to depth; breadth-first to the widest level; very deep trees can overflow recursion.',
    'Backtracking is choose, explore, undo, with exponential cost stated up front.',
    'Dynamic programming needs a state, a recurrence, base cases and a fill order.',
    'Greedy can fail where DP works, as with coin change.',
    'Trace small examples and test empty and single-element inputs to catch off-by-one errors.',
  ],
  recall: [
    {
      prompt: 'When do you use a stack?',
      answer: 'For nested or last-in-first-out structure, such as matching brackets, undo history and parsing.',
    },
    {
      prompt: 'What are the three steps of backtracking?',
      answer: 'Choose an option, explore recursively, then undo the choice.',
    },
    {
      prompt: 'What does a DP solution need?',
      answer: 'A state definition, a recurrence, base cases and an order of filling the table.',
    },
    {
      prompt: 'When is breadth-first preferred to depth-first?',
      answer: 'For shortest path in steps or grouping nodes by depth, since it visits level by level.',
    },
  ],
  exercises: [
    {
      title: '1. Valid brackets',
      prompt:
        'Given a string with brackets `()[]{}` and other characters, return true if every bracket is closed in the right order. `"([]{})"` is valid, `"(]"` and `"(("` are not, and `""` is valid.',
      starter: {
        lang: 'ts',
        file: 'isValid.ts',
        code: `export function isValid(s: string): boolean {
  // your code
}`,
      },
      hints: [
        'Push opening brackets on a stack.',
        'On a closing bracket, the top of the stack must be its opening partner.',
        'At the end the stack must be empty.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'isValid.ts',
          code: `export function isValid(s: string): boolean {
  const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
  const stack: string[] = [];
  for (const ch of s) {
    if (ch === '(' || ch === '[' || ch === '{') stack.push(ch);
    else if (ch in pairs) {
      if (stack.pop() !== pairs[ch]) return false;   // wrong partner, or nothing to close
    }
  }
  return stack.length === 0;                          // anything left open is invalid
}`,
        },
      ],
      explanation:
        'The most recently opened bracket must be closed first, which is exactly stack behaviour. Popping an empty stack returns undefined, which never equals a partner, so an extra closing bracket fails. Time and space are O(n).',
    },
    {
      title: '2. Binary search and lower bound',
      prompt:
        'Write `binarySearch(sorted, target)` returning an index or -1, and `lowerBound(sorted, target)` returning the first index whose value is at least the target (the insertion point; `sorted.length` if none). Avoid overflow-style mistakes and infinite loops.',
      starter: {
        lang: 'ts',
        file: 'search.ts',
        code: `export function binarySearch(sorted: number[], target: number): number {
  // your code
}

export function lowerBound(sorted: number[], target: number): number {
  // your code
}`,
      },
      hints: [
        'Keep lo and hi as the current range and compute mid inside the loop.',
        'For lowerBound use a half-open range [lo, hi) and move hi to mid when the value is large enough.',
        'Make sure every branch shrinks the range.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'search.ts',
          code: `export function binarySearch(sorted: number[], target: number): number {
  let lo = 0;
  let hi = sorted.length - 1;
  while (lo <= hi) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (sorted[mid] === target) return mid;
    if (sorted[mid] < target) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

export function lowerBound(sorted: number[], target: number): number {
  let lo = 0;
  let hi = sorted.length;                              // half-open range [lo, hi)
  while (lo < hi) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (sorted[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}`,
        },
      ],
      explanation:
        'Each step halves the range, so time is O(log n). The half-open version avoids the fiddly off-by-one cases and answers "first position where the condition becomes true", which generalises to many problems. Computing mid as lo + half the span avoids integer overflow in other languages.',
    },
    {
      title: '3. Level-order traversal',
      prompt:
        'For a tree where each node has a `value` and optional `children` (like the DOM), return the values grouped by depth, top to bottom. A null root gives `[]`. Do it iteratively.',
      starter: {
        lang: 'ts',
        file: 'levelOrder.ts',
        code: `export type TreeNode<T> = { value: T; children?: TreeNode<T>[] };

export function levelOrder<T>(root: TreeNode<T> | null): T[][] {
  // your code
}`,
      },
      hints: [
        'Keep the current level as an array of nodes.',
        'Record the values of the level, then build the next level from the children.',
        'Stop when a level is empty.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'levelOrder.ts',
          code: `export type TreeNode<T> = { value: T; children?: TreeNode<T>[] };

export function levelOrder<T>(root: TreeNode<T> | null): T[][] {
  if (!root) return [];
  const out: T[][] = [];
  let level: TreeNode<T>[] = [root];
  while (level.length > 0) {
    out.push(level.map((node) => node.value));
    level = level.flatMap((node) => node.children ?? []);   // the next level, built without a queue
  }
  return out;
}`,
        },
      ],
      explanation:
        'Building each level from the previous one is breadth-first without a queue and avoids the linear cost of Array.shift. Time is O(n) and space is the width of the widest level. The same shape finds the depth of a tree or the nodes at a given distance in the DOM.',
    },
    {
      title: '4. Subsets',
      prompt:
        'Return all subsets of an array of distinct items (the power set), in any order. `[1,2,3]` gives 8 subsets including `[]` and `[1,2,3]`.',
      starter: {
        lang: 'ts',
        file: 'subsets.ts',
        code: `export function subsets<T>(items: T[]): T[][] {
  // your code
}`,
      },
      hints: [
        'Every partial path is itself a subset, so record it at the start of each call.',
        'Loop over the remaining items from a start index and choose each one.',
        'After the recursive call, remove the last choice.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'subsets.ts',
          code: `export function subsets<T>(items: T[]): T[][] {
  const out: T[][] = [];
  const path: T[] = [];
  const visit = (start: number) => {
    out.push([...path]);                               // every path is a subset: copy it
    for (let i = start; i < items.length; i++) {
      path.push(items[i]);                             // choose
      visit(i + 1);                                    // explore
      path.pop();                                      // undo
    }
  };
  visit(0);
  return out;
}`,
        },
      ],
      explanation:
        'The start index prevents the same subset appearing in two orders. Copying the path matters because the array is reused. There are 2 to the n subsets, so time and output size are exponential, which is expected.',
    },
    {
      title: '5. Coin change',
      prompt:
        'Given coin values and an amount, return the fewest coins that make the amount, or -1 if impossible. `[1,2,5]`, 11 gives 3; `[2]`, 3 gives -1; amount 0 gives 0. Explain why greedy fails.',
      starter: {
        lang: 'ts',
        file: 'coinChange.ts',
        code: `export function coinChange(coins: number[], amount: number): number {
  // your code
}`,
      },
      hints: [
        'Define dp[a] as the fewest coins for amount a, with dp[0] = 0.',
        'dp[a] is the best of dp[a - coin] + 1 over coins that fit.',
        'Unreachable amounts stay Infinity; convert to -1 at the end.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'coinChange.ts',
          code: `export function coinChange(coins: number[], amount: number): number {
  const dp = new Array<number>(amount + 1).fill(Infinity);
  dp[0] = 0;
  for (let a = 1; a <= amount; a++) {
    for (const coin of coins) {
      if (coin <= a) dp[a] = Math.min(dp[a], dp[a - coin] + 1);
    }
  }
  return dp[amount] === Infinity ? -1 : dp[amount];
}`,
        },
      ],
      explanation:
        'Greedy fails for coins like [1, 3, 4] and amount 6, where 3 + 3 beats 4 + 1 + 1. The table builds optimal answers from smaller amounts. Time is amount times coins and space is the amount.',
    },
    {
      title: '6. Climbing stairs',
      prompt:
        'You can climb 1 or 2 steps at a time. Return the number of distinct ways to climb `n` steps. n = 0 or 1 gives 1, n = 2 gives 2, n = 5 gives 8. Use constant extra space.',
      starter: {
        lang: 'ts',
        file: 'climbStairs.ts',
        code: `export function climbStairs(n: number): number {
  // your code
}`,
      },
      hints: [
        'The last move was 1 step or 2 steps, so ways(n) = ways(n - 1) + ways(n - 2).',
        'That is the Fibonacci recurrence.',
        'Keep only the last two values instead of a table.',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'climbStairs.ts',
          code: `export function climbStairs(n: number): number {
  let previous = 1;                                    // ways(0)
  let current = 1;                                     // ways(1)
  for (let i = 2; i <= n; i++) {
    [previous, current] = [current, previous + current];   // ways(i) = ways(i - 1) + ways(i - 2)
  }
  return current;
}`,
        },
      ],
      explanation:
        'State is the step number, the recurrence adds the two previous states, and the base cases are 0 and 1 steps. Since only two previous values are needed, space drops from O(n) to O(1). The naive recursion without memoisation is exponential, which is the classic reason to introduce DP.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'Twenty-five problems across stacks, binary search, trees, backtracking and basic DP, each with tests, a stated complexity and, for DP, the four steps written down.',
    minutes: 360,
    steps: [
      'Solve the six problems above from a blank file with a 25 minute timer each. Write the brute force or the naive recursion in a comment before the improved version.',
      'Write tests including empty input, a single element, boundaries for binary search (first, last, absent) and an impossible coin amount.',
      'Add ten more problems from a curated list: tree depth, path sum, permutations, combinations, longest increasing subsequence, house robber. For each DP problem write state, recurrence, base cases and order.',
      'Walk the DOM: write a function that returns the depth of the deepest element and one that finds the nearest common ancestor of two nodes, and test them in jsdom.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which structure fits matching nested brackets?',
      [
        'A stack',
        'A hash set of characters',
        'A sorted array of the characters',
        'A queue where the oldest item leaves first',
      ],
      0,
      'The most recently opened bracket must be closed first, which is last-in-first-out behaviour.',
    ),
    q(
      undefined,
      'What is the time complexity of binary search on a sorted array?',
      [
        'O(log n)',
        'O(n)',
        'O(n log n)',
        'O(1)',
      ],
      0,
      'Each step halves the remaining range, so the number of steps grows with log n.',
    ),
    q(
      'Spot the bug',
      'This subsets function returns many identical empty arrays. What is wrong?',
      [
        'It pushes the shared path, not a copy',
        'It uses recursion with a start index',
        'It pops after each recursive call',
        'It loops from the start index',
      ],
      0,
      'The same array is reused and later mutated, so every stored reference ends up showing the final state. Push a copy such as [...path].',
      `const visit = (start: number) => {\n  out.push(path);\n  for (let i = start; i < items.length; i++) {\n    path.push(items[i]);\n    visit(i + 1);\n    path.pop();\n  }\n};`,
    ),
    q(
      undefined,
      'Why does the greedy approach fail for coin change in general?',
      [
        'The largest coin can block a better combination',
        'Greedy always runs in exponential time',
        'Coins cannot be sorted by value',
        'Greedy needs a stack to work',
      ],
      0,
      'With coins [1, 3, 4] and amount 6, taking 4 first gives three coins, while 3 + 3 uses two. A table over all amounts finds the best.',
    ),
    q(
      'Which is better',
      'Why build the next tree level with flatMap instead of using a queue and Array.shift?',
      [
        'shift on a large array is slow',
        'flatMap sorts the nodes by value',
        'queues cannot hold tree nodes',
        'shift changes the order of the levels',
      ],
      0,
      'Array.shift moves every remaining element, so repeated use becomes costly on big inputs. Rebuilding level by level avoids that.',
    ),
    q(
      undefined,
      'What is the base case set for the climbing stairs recurrence?',
      [
        'ways(0) = 1 and ways(1) = 1',
        'ways(0) = 0 and ways(1) = 0',
        'ways(1) = 2 and ways(2) = 3',
        'ways(2) = 1 and ways(3) = 1',
      ],
      0,
      'There is one way to stay at the bottom and one way to take a single step. Every larger value is the sum of the two before it.',
    ),
  ],
};
