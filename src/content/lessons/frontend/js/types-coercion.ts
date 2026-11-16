import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const typesCoercion: LessonSource = {
  id: 'js-types-coercion',
  title: 'Types, coercion and equality',
  level: 'Intermediate',
  summary:
    'The seven primitive types and objects, why numbers misbehave, how the engine converts values without being asked, and a short set of habits that avoid nearly every equality bug.',
  objectives: [
    'Name the primitive types and explain value versus reference comparison',
    'Predict the result of common implicit conversions and `==` comparisons',
    'Choose between `===`, `Object.is`, `||` and `??` and handle `NaN`, `null` and `undefined` safely',
  ],
  sections: [
    {
      heading: 'Primitives and objects',
      paragraphs: [
        'JavaScript has seven **primitive** types: `string`, `number`, `bigint`, `boolean`, `undefined`, `null` and `symbol`. Everything else is an **object**, including arrays, functions, dates and maps. The difference matters in two ways. Primitives are **immutable**: `"abc".toUpperCase()` returns a new string and leaves the original unchanged. And primitives are compared **by value**, while objects are compared **by reference**. Two different objects are never equal, even with identical contents.',
        'That second point explains a whole class of bugs. `[1] === [1]` is `false` because there are two arrays, and `const a = []; const b = a;` makes both names point at one array, so changing it through `b` changes it for `a`. React relies on this: it decides whether state changed by comparing references, which is why you replace an array instead of pushing onto it. When you need an independent copy, use a spread for one level or `structuredClone(value)` for a deep copy.',
        'The `typeof` operator reports the type of a value and has two famous quirks. `typeof null` is `"object"`, a mistake from the first version that can never be fixed without breaking the web, so test for null with `value === null`. And `typeof` an array is also `"object"`, so use `Array.isArray(value)` to detect arrays. Functions give `"function"`, and `typeof` on an undeclared name gives `"undefined"` instead of throwing.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'types.js',
          code: `typeof 'a';          // 'string'
typeof 42;           // 'number'
typeof 10n;          // 'bigint'
typeof undefined;    // 'undefined'
typeof null;         // 'object'   <- historical bug; use === null
typeof [];           // 'object'   <- use Array.isArray
typeof function () {}; // 'function'

[1] === [1];                       // false: two different arrays
const a = [];  const b = a;
b.push(1);
console.log(a);                    // [1]  (same array)

const copy = structuredClone({ list: [1, 2] });   // independent deep copy`,
        },
      ],
    },
    {
      heading: 'Numbers are floating point',
      paragraphs: [
        'There is one number type for integers and decimals, and it is a 64-bit floating point value. Computers store it in binary, and many decimal fractions cannot be written exactly in binary, so `0.1 + 0.2` gives `0.30000000000000004`. This is not a JavaScript bug; it happens in every language that uses these numbers. For money, store whole cents as integers. To compare decimals, compare with a small tolerance, such as `Math.abs(a - b) < Number.EPSILON`.',
        'Integers are exact only up to `Number.MAX_SAFE_INTEGER`, which is 9,007,199,254,740,991. Beyond that, neighbouring integers cannot all be represented, which matters for large ids from a database. The `bigint` type, written `123n`, handles arbitrarily large integers but does not mix with ordinary numbers in arithmetic.',
        '`NaN` means "not a number" and is the result of a failed numeric operation such as `Number("abc")`. It is the only value not equal to itself, so `NaN === NaN` is `false` and a check like `value === NaN` can never succeed. Use `Number.isNaN(value)`. Be careful when parsing: `Number("12px")` is `NaN`, while `parseInt("12px")` is `12` because it reads digits until it cannot, and an empty string becomes `0` with `Number("")`. Pick the one whose behaviour you actually want, and pass a radix to `parseInt`.',
      ],
    },
    {
      heading: 'Coercion: conversions you did not ask for',
      paragraphs: [
        'When an operator receives a value of the wrong type, the engine **coerces** it to a suitable one. The two rules that cause most surprises concern `+` and `-`. The `+` operator concatenates when either side is a string, so `"5" + 3` is `"53"`. The `-`, `*` and `/` operators always work on numbers, so `"5" - 3` is `2`. The same value behaves differently depending on the operator, which is why you convert explicitly with `Number(x)` or `String(x)` at the boundaries where data enters your program, such as form inputs and URL parameters, which are always strings.',
        'Coercion to a boolean decides `if`, `&&`, `||` and `!`. There are exactly eight **falsy** values: `false`, `0`, `-0`, `0n`, `""`, `null`, `undefined` and `NaN`. Everything else is **truthy**, including `"0"`, `"false"`, `[]` and `{}`. An empty array being truthy catches people out, so test `array.length` instead.',
        'The loose equality operator `==` coerces before comparing, using rules that are easy to misremember: `0 == "0"` is true, `"" == 0` is true, `null == undefined` is true, and `null == 0` is false. The strict operator `===` never coerces: different types are never equal. The habit that works is to use `===` and `!==` everywhere. The one common exception is `value == null`, which is true for both `null` and `undefined` and is a compact way to check for "no value". `Object.is(a, b)` is like `===` except that it treats `NaN` as equal to itself and tells `0` from `-0`.',
      ],
      walkthrough: {
        title: 'How the engine evaluates three expressions',
        steps: [
          '`"5" + 3`: the operator is `+` and one side is a string, so it converts `3` to `"3"` and concatenates. The result is `"53"`.',
          '`"5" - 3`: subtraction only works on numbers, so it converts `"5"` to `5` and subtracts. The result is `2`.',
          '`0 == "0"`: the types differ, so `==` converts the string to a number, giving `0 == 0`, which is true.',
          '`0 === "0"`: the types differ and `===` never coerces, so the result is false.',
          '`null == undefined` is true by a special rule, while `null === undefined` is false because the types differ.',
          '`if ([])`: an array is an object, and every object is truthy, so the branch runs even though the array is empty.',
        ],
      },
    },
    {
      heading: 'null, undefined and safe defaults',
      paragraphs: [
        '`undefined` means "no value has been assigned": a variable declared but not set, a missing property, a function that returned nothing. `null` means "deliberately empty", a value a programmer chose. Treat both as "nothing here", and prefer to return `null` yourself when a lookup finds nothing, so that `undefined` is reserved for "never set".',
        'Two operators make handling them clean. **Optional chaining**, `user?.address?.city`, stops and returns `undefined` if anything along the path is `null` or `undefined`, instead of throwing. **Nullish coalescing**, `value ?? fallback`, uses the fallback only when the value is `null` or `undefined`. It replaces the older `value || fallback`, which also replaces every falsy value and so breaks legitimate `0`, `""` and `false`.',
      ],
      callout: {
        tone: 'warn',
        title: 'The || default bug',
        body: 'A quantity input of `0` with `const qty = input || 1` becomes 1, because `0` is falsy. Use `input ?? 1` so only a missing value gets the default. The same mistake happens with an empty string for a name and with `false` for a setting.',
      },
      code: [
        {
          lang: 'javascript',
          file: 'defaults.js',
          code: `const input = 0;
console.log(input || 10);     // 10   (0 is falsy, so it is replaced)
console.log(input ?? 10);     // 0    (only null or undefined are replaced)

const user = { profile: null };
console.log(user.profile?.name);          // undefined, no TypeError
console.log(user.profile?.name ?? 'Guest'); // 'Guest'

Number.isNaN(Number('abc'));  // true
Object.is(NaN, NaN);          // true
NaN === NaN;                  // false`,
        },
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [Modern JavaScript Tutorial](https://javascript.info/) has chapters on data types, type conversions, comparisons and the nullish operator, and the [MDN JavaScript Guide](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide) covers the same ground as a reference. The types and grammar book of [You Don\'t Know JS](https://github.com/getify/You-Dont-Know-JS) is the deepest treatment of coercion, and the [33 JS Concepts list](https://github.com/leonardomso/33-js-concepts) includes primitive types, type coercion and equality as checkpoints.',
      ],
    },
  ],
  takeaways: [
    'Primitives are immutable and compared by value; objects are compared by reference.',
    '`typeof null` is `"object"` and arrays are objects, so use `=== null` and `Array.isArray`.',
    'Numbers are floating point: `0.1 + 0.2` is not `0.3`, and `NaN` is not equal to itself.',
    '`+` concatenates if either side is a string; other arithmetic operators convert to numbers.',
    'There are eight falsy values; `[]` and `{}` are truthy.',
    'Use `===`, `??` and `?.`, and convert input explicitly at the boundary.',
  ],
  recall: [
    {
      prompt: 'List the eight falsy values.',
      answer: '`false`, `0`, `-0`, `0n`, the empty string, `null`, `undefined` and `NaN`.',
    },
    {
      prompt: 'Why is `[1] === [1]` false?',
      answer: 'Objects are compared by reference, and the two literals create two different arrays.',
    },
    {
      prompt: 'What is the difference between `||` and `??` for defaults?',
      answer: '`||` replaces any falsy value, including 0 and the empty string. `??` replaces only `null` and `undefined`.',
    },
    {
      prompt: 'How do you correctly test for NaN and for an array?',
      answer: 'Use `Number.isNaN(value)` because `NaN !== NaN`, and `Array.isArray(value)` because `typeof` returns "object" for arrays.',
    },
  ],
  exercises: [
    {
      title: 'Predict the coercion',
      prompt:
        'Write down the result of each expression before you run it. Then fix `parseQuantity` so that an input of "0" stays 0, an empty or non-numeric string becomes 1, and a valid number is returned as a number.',
      starter: {
        lang: 'javascript',
        file: 'exercise.js',
        code: `console.log('3' + 4);
console.log('3' - 1);
console.log(null == 0);
console.log(null >= 0);
console.log([] == false);
console.log(typeof NaN);
console.log(0.1 * 3 === 0.3);

function parseQuantity(text) {
  return Number(text) || 1;      // bug
}
console.log(parseQuantity('0'), parseQuantity(''), parseQuantity('abc'), parseQuantity('5'));`,
      },
      hints: [
        'For each line, decide which operator is involved and which coercion rule applies.',
        '`null >= 0` uses relational comparison, which converts null to 0, unlike `==`.',
        'For parseQuantity, separate "is this a valid number" from "is this zero".',
      ],
      solution: [
        {
          lang: 'javascript',
          file: 'exercise.js',
          code: `// '3' + 4        -> '34'      (+ with a string concatenates)
// '3' - 1        -> 2         (- converts to numbers)
// null == 0      -> false     (== treats null as equal only to undefined)
// null >= 0      -> true      (relational comparison converts null to 0)
// [] == false    -> true      ([] becomes '' then 0; false becomes 0)
// typeof NaN     -> 'number'
// 0.1 * 3 === 0.3 -> false    (floating point: 0.30000000000000004)

function parseQuantity(text) {
  if (text.trim() === '') return 1;
  const n = Number(text);
  return Number.isNaN(n) ? 1 : n;
}
// parseQuantity('0') -> 0, '' -> 1, 'abc' -> 1, '5' -> 5`,
        },
      ],
      explanation:
        'The bug was using `||`, which treats 0 as missing. Checking for an empty string and for NaN separately keeps a real zero.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small page that logs a table of coercion results and a quantity field that handles zero, empty input and bad text correctly.',
    minutes: 25,
    steps: [
      'Create `types.html` and log a table (use `console.table`) of ten expressions covering `+`, `-`, `==`, `===`, `typeof` and falsy checks. Write your prediction in a comment before each one.',
      'Add a number input for quantity. Read its value (always a string), convert it explicitly, and show the parsed result on the page. Test with 0, an empty field, and text.',
      'Reproduce the `||` default bug with a quantity of 0, then fix it with an explicit check or `??`.',
      'Show that `[1] === [1]` is false, then use `structuredClone` to copy a nested object and prove that changing the copy leaves the original alone.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'What does this log?',
      ['53 2', '8 2', '53 8', '8 8'],
      0,
      'The `+` operator concatenates when one side is a string, giving `"53"`. The `-` operator converts the string to a number, giving 2.',
      `console.log('5' + 3, '5' - 3);`,
    ),
    q(
      'Predict the output',
      'What does this log?',
      ['object', 'null', 'undefined', 'number'],
      0,
      '`typeof null` is `"object"`, a historical mistake that cannot be corrected without breaking existing sites. Test for null with `value === null`.',
      `console.log(typeof null);`,
    ),
    q(
      'Predict the output',
      'What does this log?',
      ['10 0', '0 10', '10 10', '0 0'],
      0,
      'The value 0 is falsy, so `||` replaces it with 10. The `??` operator only replaces `null` and `undefined`, so it keeps 0.',
      `const n = 0;\nconsole.log(n || 10, n ?? 10);`,
    ),
    q(
      'Predict the output',
      'What does this log?',
      ['true false', 'true true', 'false true', 'false false'],
      0,
      '`null == undefined` is true by a special rule in loose equality. The strict comparison sees two different types, so `===` is false.',
      `console.log(null == undefined, null === undefined);`,
    ),
    q(
      'Spot the bug',
      'This check never runs the branch, even when the quantity text is not a number. What is wrong?',
      [
        'NaN never equals itself; use Number.isNaN',
        'The value must first be turned into a string',
        'The if statement needs a loose equality check',
        'Number cannot parse text from an input at all',
      ],
      0,
      '`NaN === NaN` is false, so a comparison with `NaN` can never be true. `Number.isNaN(qty)` is the correct test.',
      `const qty = Number(input);\nif (qty === NaN) {\n  showError();\n}`,
    ),
    q(
      'Which is better',
      'A settings object may have `volume: 0`. Which default keeps a stored 0?',
      ['`settings.volume ?? 50`', '`settings.volume || 50`', '`Boolean(settings.volume) && 50`', '`!settings.volume`'],
      0,
      'Only `??` limits the fallback to `null` and `undefined`. The other forms treat 0 as missing and would reset a muted volume to 50.',
    ),
  ],
};
