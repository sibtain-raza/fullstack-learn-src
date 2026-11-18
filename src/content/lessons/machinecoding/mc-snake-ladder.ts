import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const mcSnakeLadder: LessonSource = {
  id: 'mc-snake-ladder',
  title: 'Machine coding: snake and ladder (config-driven, with pluggable dice and rules)',
  level: 'Intermediate',
  summary:
    'A game problem reported at PhonePe and Atlassian. A Java solution where the board, snakes, ladders and dice are configuration and strategies, players take turns from a queue, and the winning rule can change. Teaches the validation traps (jump loops), deterministic dice for testing, and how to absorb the usual extensions.',
  objectives: [
    'Model a board with jumps as a map and validate configuration, including loops and overlapping jumps',
    'Inject the dice as a strategy so that the game is deterministic in tests and extensible in play',
    'Run turns from a queue of players and report each move in the required output format',
    'Absorb extensions: multiple dice, exact finish, extra turn on six, and several winners',
  ],
  designFirst:
    'Set a 60-minute timer and attempt it first. Input: board size N (a square N by N, so N*N cells), S snakes as `head tail` (head greater than tail), L ladders as `bottom top`, then P player names. The dice returns 1 to 6. Players start at 0, move in turn order, and land on the cell number rolled. If a move would go past N*N the player stays; landing on a snake head moves down to its tail, on a ladder bottom moves up to its top. The first player to land exactly on N*N wins. Print lines like `Ana rolled 4 and moved from 10 to 14`, and `Ana wins the game`.',
  sections: [
    {
      heading: 'The problem and why the details matter',
      paragraphs: [
        'Snake and ladder is a favourite because the rules are known to everyone, so the whole round is about design quality and edge cases. It has been reported at PhonePe (a config-driven version) and Atlassian (the 60-minute "code design" round, where a candidate who picked the wrong core data structure was rejected). The interviewer is scoring whether you separate **configuration** (board size, snake and ladder positions, number of dice) from **mechanism** (the turn loop), whether you can **test deterministically** despite randomness, and how you handle the awkward rules.',
        'The core data structure is the one decision to get right. Snakes and ladders are both **jumps**: a cell number that sends you to another cell number. Store them in a single `Map<Integer, Integer>` from start cell to end cell, and applying a jump is one lookup after each move. Do not model snakes and ladders as separate class hierarchies with a common base unless the statement needs it, because the behaviour is identical (they differ only in direction). The statement\'s wording, "snake head to tail" and "ladder bottom to top", is just input naming. A grid of cells with `Cell` objects holding a pointer is also acceptable but heavier, and it is easy to over-build.',
        '**Validation** is where careful candidates stand out. A bad configuration should be rejected up front, with a clear message: a jump that starts or ends outside `[1, N*N]`; a snake whose head is not above its tail, or a ladder whose top is not above its bottom; two jumps starting on the same cell; a jump that starts on the final cell (the winning cell must be reachable); and, most subtly, **chains and loops**: a ladder that ends on a snake head is legal (you slide down again), but a cycle such as ladder 5 to 20 and snake 20 to 5 would loop forever if you resolve jumps repeatedly. Decide the rule (one jump per landing, so a landing from a ladder onto a snake head is applied once, or resolved to a final cell) and state it. Resolving once per move and detecting cycles at configuration time are both defensible.',
      ],
    },
    {
      heading: 'The solution',
      paragraphs: [
        'The pieces are small. `Board(size, jumps)` validates and answers `resolve(position)`, applying a jump if one exists. `Dice` is an interface with `roll()`: `RandomDice` for play and `FixedDice` (a scripted list of values) for tests, which is the seam that makes the game testable and is the one an interviewer is most likely to extend (two dice, a crooked dice). `Player` has a name and a position. `Game` holds the board, a `Deque<Player>` for turn order, the dice, and the loop: take the next player, roll, compute the target, apply the boundary rule, resolve jumps, move, print, and either declare a winner or put the player at the back of the queue.',
        'The boundary rule from the statement is **exact finish**: if `position + roll > N*N` the player stays. The winning check is `newPosition == N*N`. Keeping the rules in a small `RuleSet` or in clearly named methods (`target`, `isWin`) makes variants cheap: "overshoot bounces back" or "any roll that reaches or passes the end wins" is a different implementation of one method. Output is produced by a `Consumer<String>` or returned as a list of lines, so that tests can compare it exactly.',
      ],
      code: [
        {
          lang: 'java',
          file: 'SnakeLadder.java',
          code: `import java.util.*;
import java.util.function.Consumer;

interface Dice { int roll(); }
class RandomDice implements Dice {
  private final Random rnd; private final int sides;
  RandomDice(long seed, int sides) { this.rnd = new Random(seed); this.sides = sides; }
  public int roll() { return rnd.nextInt(sides) + 1; }
}
class FixedDice implements Dice {                                        // scripted rolls: makes every test deterministic
  private final Iterator<Integer> it;
  FixedDice(List<Integer> rolls) { this.it = rolls.iterator(); }
  public int roll() { if (!it.hasNext()) throw new IllegalStateException("Dice script exhausted"); return it.next(); }
}
class CompositeDice implements Dice {                                    // the usual extension: roll two dice and add them
  private final Dice a, b;
  CompositeDice(Dice a, Dice b) { this.a = a; this.b = b; }
  public int roll() { return a.roll() + b.roll(); }
}

class Board {
  final int last;                                                         // N * N, the winning cell
  private final Map<Integer, Integer> jumps = new HashMap<>();            // snakes and ladders are both just "start -> end"

  Board(int n, List<int[]> snakes, List<int[]> ladders) {
    if (n < 2) throw new IllegalArgumentException("Board must be at least 2x2");
    this.last = n * n;
    for (int[] s : snakes) add(s[0], s[1], true);
    for (int[] l : ladders) add(l[0], l[1], false);
    checkNoCycles();
  }

  private void add(int start, int end, boolean snake) {
    String kind = snake ? "Snake" : "Ladder";
    if (start < 1 || start > last || end < 1 || end > last) throw new IllegalArgumentException(kind + " " + start + "->" + end + " is outside the board");
    if (snake && start <= end) throw new IllegalArgumentException("Snake head must be above its tail: " + start + "->" + end);
    if (!snake && start >= end) throw new IllegalArgumentException("Ladder top must be above its bottom: " + start + "->" + end);
    if (start == last) throw new IllegalArgumentException("A jump cannot start on the winning cell " + last);
    if (jumps.putIfAbsent(start, end) != null) throw new IllegalArgumentException("Two jumps start on cell " + start);
  }

  private void checkNoCycles() {                                          // a chain such as 5->20 and 20->5 would never settle
    for (int start : jumps.keySet()) {
      Set<Integer> seen = new HashSet<>();
      for (Integer cur = start; cur != null; cur = jumps.get(cur)) {
        if (!seen.add(cur)) throw new IllegalArgumentException("Jumps form a loop through cell " + cur);
      }
    }
  }

  /** Follow jumps until the player settles (chains are legal: a ladder may end on a snake head). */
  int resolve(int position) {
    Integer next;
    while ((next = jumps.get(position)) != null) position = next;
    return position;
  }
}

class Player { final String name; int position = 0; Player(String name) { this.name = name; } }

class Game {
  private final Board board;
  private final Dice dice;
  private final Deque<Player> turns = new ArrayDeque<>();
  private final Consumer<String> out;

  Game(Board board, Dice dice, List<String> names, Consumer<String> out) {
    if (names.size() < 2) throw new IllegalArgumentException("Need at least two players");
    if (new HashSet<>(names).size() != names.size()) throw new IllegalArgumentException("Player names must be unique");
    this.board = board; this.dice = dice; this.out = out;
    names.forEach(n -> turns.addLast(new Player(n)));
  }

  /** Plays to the end and returns the winner. */
  Player play() {
    while (true) {
      Player p = turns.pollFirst();
      int roll = dice.roll();
      int from = p.position;
      int target = from + roll;
      if (target > board.last) {                                          // exact finish: an overshoot means staying put
        out.accept(p.name + " rolled " + roll + " and stays at " + from);
      } else {
        p.position = board.resolve(target);
        out.accept(p.name + " rolled " + roll + " and moved from " + from + " to " + p.position);
        if (p.position == board.last) { out.accept(p.name + " wins the game"); return p; }
      }
      turns.addLast(p);                                                   // to the back of the queue: turn order is a rotation
    }
  }
}`,
        },
        {
          lang: 'java',
          file: 'Demo.java',
          code: `import java.util.*;

/** Try it: javac SnakeLadder.java Demo.java && java Demo */
public class Demo {
  public static void main(String[] args) {
    Board board = new Board(3,                                          // a 3 x 3 board: cells 1 to 9
        List.of(new int[] {8, 3}),                                      // a snake from 8 down to 3
        List.of(new int[] {2, 6}));                                     // a ladder from 2 up to 6
    Dice dice = new FixedDice(List.of(2, 4, 2, 5));                     // scripted rolls: the game is the same every run
    Game game = new Game(board, dice, List.of("Asha", "Ravi"), System.out::println);
    Player winner = game.play();
    System.out.println("winner: " + winner.name + " on cell " + winner.position);
  }
}`,
        },
      ],
      walkthrough: {
        title: 'A 5x5 board with one snake and one ladder, scripted dice',
        steps: [
          'Configuration: board 5 (25 cells), snake `17 -> 7`, ladder `3 -> 22`, players Ana and Ben, and a `FixedDice` scripted `[3, 6, 4, 6, 3, 5, 1, ...]`. `Board` validates every jump (inside the board, correct direction, no duplicates, no loop) before the game starts.',
          'Ana rolls 3 and lands on cell 3, which is a ladder bottom. `resolve(3)` returns 22, so the output is `Ana rolled 3 and moved from 0 to 22`. Ana goes to the back of the queue.',
          'Ben rolls 6 and moves from 0 to 6 (no jump). Then Ana rolls 4: target 26 is above the last cell 25, so the **exact finish** rule applies and the output is `Ana rolled 4 and stays at 22`.',
          'Ben rolls 6 and moves from 6 to 12. Ana rolls 3, target 25 equals the last cell, `resolve(25)` has no jump, and the output is `Ana rolled 3 and moved from 22 to 25` followed by `Ana wins the game`. `play()` returns Ana.',
          'Because the dice is scripted, the output is identical on every run, so the test can assert the exact list of lines. With `RandomDice(seed = 42, sides = 6)` the game is also reproducible for a given seed, which is the right way to demo random behaviour in a review.',
          'The interviewer asks for two dice. You wrap two `RandomDice` instances in a `CompositeDice` and pass it to `Game`. Nothing in `Game`, `Board` or `Player` changes, and you add a sample run. Asked for "roll again on a 6", you change one method in `Game` (after a 6, do not move the player to the back of the queue), and you mention the cap on consecutive sixes that real rules add.',
        ],
      },
    },
    {
      heading: 'Extensions, variants and the checklist',
      paragraphs: [
        '**Common extensions.** **Multiple dice or a crooked dice** (a `Dice` implementation that only returns even numbers). **Extra turn on a six** (a loop around the turn, with a limit of three in a row, after which the move is cancelled). **Overshoot rules** (bounce back from the end, or win on reaching or passing it). **Several winners**: the game continues until `k` players have finished, finished players leave the queue, and the output lists the ranking. **Safe cells** where a snake does nothing. **Minimum-throws question**: given the board, what is the fewest rolls to reach the end? This is a breadth-first search over cells 1 to N*N where each cell has up to six neighbours (and jumps are resolved on landing), a classic that is worth knowing (`O(N*N)`), and one interviewers pair with this problem when the round has time left.',
        '**Edge cases to test.** A ladder whose top is a snake head (chain: one landing may move you twice, as `resolve` loops), a snake on cell 1 or the cell just before the end, a jump from the final cell (rejected), overlapping snake and ladder starts (rejected), two players with the same name (rejected), a player rolling exactly onto the final cell by way of a ladder, and an exhausted scripted dice. Also run the game with a fixed seed 1,000 times and assert that each game ends (no infinite loop), which would catch a hidden loop in jumps or a rule that makes the end unreachable.',
        'The scoring pattern is the same as in every machine-coding round. Working output for the sample is the gate. Separation of board, dice, player and game, with the dice and rules injectable, shows structure. Validation, clear messages and a deterministic test show care. A candidate who builds a `Cell` class hierarchy, a `GameFactory` and an observer system for a 60-minute round has spent time that the mandatory features needed.',
      ],
    },
  ],
  takeaways: [
    'Snakes and ladders are both jumps, so one Map from start cell to end cell models them, and one lookup applies them.',
    'Validate configuration up front: inside the board, correct direction, no duplicate starts, no jump from the final cell, and no loops.',
    'Inject the dice as a strategy: a scripted FixedDice makes tests deterministic, a seeded RandomDice makes demos reproducible.',
    'Keep turn order as a rotating Deque and the rules in small named methods, so variants such as extra turns or other finish rules are small changes.',
    'Exact finish means an overshooting roll leaves the player in place; the win check is landing on the last cell.',
    'The minimum-rolls follow-up is a breadth-first search over the cells, with jumps resolved on landing.',
  ],
  recall: [
    {
      prompt: 'How do you model snakes and ladders in the simplest way?',
      answer: 'As a single Map<Integer, Integer> from the start cell to the end cell. After each move, resolve the position through the map. They differ only in direction, which validation checks.',
    },
    {
      prompt: 'Which configuration errors should be rejected?',
      answer: 'Jumps outside the board, a snake not going down or a ladder not going up, two jumps starting on the same cell, a jump starting on the winning cell, and loops among chained jumps.',
    },
    {
      prompt: 'Why inject the dice?',
      answer: 'It lets tests use a scripted dice for exact, repeatable output, lets demos use a seeded random dice, and makes extensions such as two dice or a crooked dice a new class.',
    },
    {
      prompt: 'How does a roll that overshoots the last cell behave under exact finish?',
      answer: 'The player stays where they are, and the turn passes to the next player. Only landing exactly on the last cell wins.',
    },
    {
      prompt: 'How do you find the minimum number of rolls to finish?',
      answer: 'Breadth-first search over the cells: from each cell try rolls 1 to 6, resolve any jump on landing, and the first time the last cell is reached gives the minimum.',
    },
  ],
  exercises: [
    {
      title: 'Extra turn on six, several winners and minimum rolls',
      prompt:
        'Extend the solution: (1) a player who rolls a 6 gets another turn, up to three in a row (the third six is ignored and ends the turn); (2) the game continues until all but one player have finished, printing the ranking at the end; (3) implement `minRolls(board)` using BFS and explain why it is correct; (4) list which classes you changed.',
      hints: [
        'Wrap the roll in a loop with a counter of consecutive sixes.',
        'Finished players are removed from the queue and added to a results list.',
        'BFS over cells 0 to N*N, where an edge goes from a cell to resolve(cell + r) for r in 1..6 when it stays within the board.',
        'Only Game changes for (1) and (2); (3) is a new method on Board.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Extensions.java',
          code: `// (1) and (2): a replacement play() in Game
List<Player> playToRanking() {
  List<Player> ranking = new ArrayList<>();
  while (turns.size() > 1) {
    Player p = turns.pollFirst();
    int sixes = 0;
    while (true) {
      int roll = dice.roll();
      if (roll == 6 && ++sixes == 3) { out.accept(p.name + " rolled a third six and loses the turn"); break; }
      int from = p.position, target = from + roll;
      if (target > board.last) out.accept(p.name + " rolled " + roll + " and stays at " + from);
      else { p.position = board.resolve(target); out.accept(p.name + " rolled " + roll + " and moved from " + from + " to " + p.position); }
      if (p.position == board.last) { ranking.add(p); out.accept(p.name + " finishes in place " + ranking.size()); break; }
      if (roll != 6) break;                                               // anything but a six ends the turn
    }
    if (p.position != board.last) turns.addLast(p);                       // finished players leave the rotation
  }
  if (!turns.isEmpty()) ranking.add(turns.pollFirst());                   // the last one standing is last
  return ranking;
}

// (3) In Board: the fewest rolls from cell 0 to the last cell (BFS: every roll costs 1, so the first arrival is the shortest)
int minRolls() {
  int[] dist = new int[last + 1];
  Arrays.fill(dist, -1);
  Deque<Integer> queue = new ArrayDeque<>();
  dist[0] = 0; queue.add(0);
  while (!queue.isEmpty()) {
    int cur = queue.poll();
    if (cur == last) return dist[cur];
    for (int roll = 1; roll <= 6; roll++) {
      int target = cur + roll;
      if (target > last) continue;                                        // exact finish: this roll is not a move
      int landed = resolve(target);
      if (dist[landed] == -1) { dist[landed] = dist[cur] + 1; queue.add(landed); }
    }
  }
  return -1;                                                              // the end cannot be reached (a bad board)
}
// BFS is correct because every edge has the same cost (one roll), so cells are first reached with the smallest roll count.
// (4) Changed: Game (a new play method) and Board (minRolls). Dice, Player and the validation are unchanged.`,
        },
      ],
      explanation:
        'The extra-turn loop and the ranking only touch Game because the rules are isolated there. BFS finds the minimum because every roll costs one, so the first time the last cell is dequeued its distance is the smallest. The dice, player and validation code are unchanged.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A snake and ladder program with validated configuration, injectable dice, deterministic scripted tests, the extra-turn and ranking extensions, and a minimum-rolls BFS verified against a brute-force simulation.',
    minutes: 80,
    steps: [
      'Attempt the problem in 60 minutes. Write the input and the exact expected output for a 5x5 board with scripted dice before you code.',
      'Compare with the solution. Add the configuration validation and write one failing-input test for each rule (outside the board, wrong direction, duplicate start, final cell, loop).',
      'Run 1,000 seeded random games on several boards and assert that every game terminates. Make a board with a loop and see the validation reject it.',
      'Implement the extra turn on six, the multi-winner ranking and the two-dice composite from the exercise.',
      'Implement `minRolls` with BFS and check it against a brute-force search over all scripted dice sequences up to a depth on a small board.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'A game with these jumps never finishes when a player lands on cell 5. What is the problem?',
      [
        'The jumps form a loop, and nothing validated or stopped it',
        'The dice should return values from 0 to 5 instead of 1 to 6',
        'The players should be stored in a HashMap instead of a Deque',
        'The board size should be an even number for the game to end',
      ],
      0,
      'Cell 5 jumps to 20 and cell 20 jumps back to 5, so resolving the position never settles. Configuration validation must detect loops before the game starts.',
      `ladder: 5 -> 20\nsnake:  20 -> 5\n// resolve(5) follows the jumps forever`,
    ),
    q(
      undefined,
      'Which data structure is the simplest model for snakes and ladders together?',
      [
        'A map from the start cell to the end cell',
        'A separate class hierarchy for snakes and for ladders',
        'A two-dimensional array that stores every cell of the board',
        'A list of players with their snake and ladder counts',
      ],
      0,
      'Both are jumps that differ only in direction, so a single start-to-end map handles them with one lookup after each move.',
    ),
    q(
      'Predict the output',
      'The board has 25 cells. Ana is on cell 22 and rolls a 4 with exact finish. What is printed?',
      [
        'Ana rolled 4 and stays at 22',
        'Ana rolled 4 and moved from 22 to 26',
        'Ana rolled 4 and wins the game',
        'Ana rolled 4 and moved from 22 to 24',
      ],
      0,
      'The target 26 is beyond the last cell 25, so under exact finish the move does not happen and the turn passes to the next player.',
      `int target = position + roll;   // 22 + 4 = 26\nif (target > board.last) { /* ? */ }`,
    ),
    q(
      'Which is better',
      'How should the game handle the randomness of the dice so that it can be tested?',
      [
        'Inject a Dice interface with a scripted implementation for tests',
        'Call Math.random directly inside the game loop and compare roughly',
        'Run each test ten thousand times and assert the average result',
        'Skip testing the game loop because dice results cannot be predicted',
      ],
      0,
      'A Dice seam lets tests script exact rolls and assert exact output, and a seeded random dice makes demos reproducible.',
    ),
    q(
      undefined,
      'Which algorithm gives the minimum number of rolls to reach the last cell?',
      [
        'Breadth-first search over cells, resolving jumps on landing',
        'Depth-first search that returns the first path to the last cell',
        'Sorting the cells by number and walking through them in order',
        'Trying one hundred random games and taking the shortest one',
      ],
      0,
      'Each roll costs the same, so BFS reaches every cell with the fewest rolls first. DFS and random sampling do not guarantee the minimum.',
    ),
    q(
      undefined,
      'The interviewer asks "roll again on a six, but at most three times in a row". Where does the change belong?',
      [
        'In the turn logic of Game, as a loop with a counter of sixes',
        'In the Board class, since the board decides who plays next',
        'In the Player class, which should roll the dice for itself',
        'In the configuration parser that reads the snakes and ladders',
      ],
      0,
      'Turn flow is the game\'s responsibility. The loop with a consecutive-sixes counter changes only that method, leaving the board, dice and players untouched.',
    ),
  ],
};
