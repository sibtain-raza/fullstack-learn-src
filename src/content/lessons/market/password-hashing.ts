import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const passwordHashing: LessonSource = {
  id: 'mk-password-hashing',
  title: 'Storing passwords: argon2id, salts and a login that does not leak',
  level: 'Beginner',
  summary:
    'Register and log in buyers and sellers without ever storing a password: why a fast hash is the wrong tool, how argon2id and a random salt fix it, and how to write a login path that gives an attacker nothing to learn.',
  objectives: [
    'Explain why passwords need a slow, memory-hard hash with a per-user salt',
    'Hash and verify with argon2id and store the parameters inside the hash string',
    'Compare secrets in constant time and make unknown-user and wrong-password indistinguishable',
    'Validate sign-up input and refuse to create privileged roles through public sign-up',
  ],
  sections: [
    {
      heading: 'Why SHA-256 is the wrong answer',
      paragraphs: [
        'The first rule is that you never store a password, and you never store anything that can be turned back into one. You store a **hash**: a one-way function of the password. At login you hash what the user typed and compare. The mistake most people make is to reach for a general-purpose hash such as SHA-256, which is fast by design, and speed is exactly what an attacker wants.',
        'Assume your database leaks one day (it is the scenario you design for, not a paranoid one). The attacker now has every hash and unlimited time on their own hardware. A modern graphics card computes billions of SHA-256 hashes per second, so any password a human would choose falls in minutes by trying a dictionary of common passwords and variations. Two further weaknesses compound this. Without a **salt**, identical passwords produce identical hashes, so one cracked hash cracks every user who chose it, and precomputed "rainbow tables" work. And a hash with no tunable cost cannot be made slower as hardware gets faster.',
        'A **password hash** fixes all three. It is deliberately slow (tens of milliseconds, which a user never notices and an attacker multiplies by billions), it mixes in a random per-user **salt** (so every hash is unique and tables are useless), and it has a cost parameter you can raise over time. The modern recommendation is **argon2id**, which is also **memory-hard**: each guess needs, say, 19 MiB of RAM, which wrecks the economics of GPUs and custom chips that have lots of compute and little memory per core.',
      ],
    },
    {
      heading: 'argon2id in Go, with the parameters stored in the hash',
      paragraphs: [
        'The `golang.org/x/crypto/argon2` package gives you `IDKey(password, salt, time, memoryKiB, threads, keyLen)`. We use the OWASP minimum: 19 MiB of memory, 2 passes, 1 lane and a 32 byte output. On the laptop this course was written on, one hash takes about 35 ms, which is invisible at login and punishing at scale.',
        'The code below does two things beyond calling the library. First it generates a **16 byte random salt** with `crypto/rand` (never `math/rand`, which is predictable). Second it writes the result as one self-describing string, `$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>`. Storing the parameters inside the string is the important design choice: in two years you will want to raise the cost, and because each stored hash records the cost it was made with, old hashes still verify while new ones use the new settings. You can even re-hash a user\'s password at their next successful login.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/identity/password.go',
          code: `func HashWith(password string, p Params) (string, error) {
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	key := argon2.IDKey([]byte(password), salt, p.Time, p.MemoryKiB, p.Threads, p.KeyLen)
	return fmt.Sprintf("$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s",
		argon2.Version, p.MemoryKiB, p.Time, p.Threads, b64.EncodeToString(salt), b64.EncodeToString(key)), nil
}

func Verify(password, encoded string) (bool, error) {
	// ...split the string and parse m, t, p, salt and the expected key...
	got := argon2.IDKey([]byte(password), salt, p.Time, p.MemoryKiB, p.Threads, uint32(len(want)))
	return subtle.ConstantTimeCompare(got, want) == 1, nil
}`,
        },
      ],
      walkthrough: {
        title: 'What Verify does with a stored hash',
        steps: [
          'Split the string on `$`. Anything that is not six parts starting with `argon2id` returns `ErrBadHash`, so a corrupted or foreign hash is an error rather than a silent "wrong password".',
          'Read the version, then the memory, time and thread counts from the string itself, not from a global, so a hash made with older settings still verifies.',
          'Decode the salt and the expected key from base64. The expected key length tells us how many bytes to derive.',
          'Run argon2id on the **typed** password with the **stored** salt and parameters.',
          'Compare the two keys with `subtle.ConstantTimeCompare`, which takes the same time wherever the first difference is, and return the boolean.',
        ],
      },
      callout: {
        tone: 'deep',
        title: 'Why constant time matters',
        body: 'A plain `==` on byte slices stops at the first differing byte, so a wrong guess that matches more leading bytes takes measurably longer. Over many requests an attacker can use that timing to recover a secret byte by byte. ConstantTimeCompare always looks at every byte. It rarely matters for hashes that are already random, but it is the correct habit for every secret you compare, including tokens and signatures.',
      },
    },
    {
      heading: 'A login path that gives nothing away',
      paragraphs: [
        'Registration and login are where small leaks hide. The first leak is the **error message**. If the API answers "no such user" for an unknown email and "wrong password" for a known one, an attacker can test any list of emails and learn who has an account. The fix is one message for both cases: "invalid email or password", with the same status code, 401.',
        'The second leak is **time**. If an unknown email returns immediately but a known one spends 35 ms hashing, the response time reveals the difference even though the text is identical. The marketplace closes this by hashing against a **dummy hash** created at startup whenever the email is not found, so both paths spend the same time. A test then checks that the two error values are identical.',
        'On the way in, validate the input. Normalise the email (trim spaces, lower-case it) so `Ana@Example.com` and `ana@example.com` are one account, and parse it with `net/mail`. Require a minimum password length (we use 10 characters) rather than arbitrary complexity rules; length is what actually helps, and a user is free to use a password manager. Limit the request body to a megabyte and reject unknown JSON fields so a client cannot slip in extra data.',
        'Finally, decide which roles a stranger on the internet may claim. Sign-up accepts only `buyer` and `seller`. Anything else, especially `admin`, is rejected with a 422, and admins are created some other way (a migration, a command-line tool). A role field the client sends is a **request**, never a fact; the server decides what it is willing to believe.',
      ],
    },
  ],
  takeaways: [
    'Store a slow, salted, memory-hard hash (argon2id), never the password and never a fast hash like SHA-256.',
    'Generate the salt with crypto/rand and store the algorithm and cost parameters inside the hash string so they can be raised later.',
    'Compare secrets with subtle.ConstantTimeCompare so timing reveals nothing.',
    'Return one identical error for unknown email and wrong password, and spend the same time on both by verifying against a dummy hash.',
    'Normalise emails, require length not complexity, cap the body, reject unknown fields, and never let public sign-up create an admin.',
  ],
  recall: [
    {
      prompt: 'Name three reasons a plain SHA-256 of the password is not enough.',
      answer: 'It is too fast to brute-force, it has no per-user salt so equal passwords match and rainbow tables work, and it has no cost parameter to raise as hardware improves.',
    },
    {
      prompt: 'Why store the argon2 parameters inside the hash string?',
      answer: 'Each hash records the cost it was made with, so you can raise the settings later while old hashes still verify, and re-hash users on their next login.',
    },
    {
      prompt: 'What are the two ways a login endpoint can reveal that an account exists?',
      answer: 'Different error messages for unknown email and wrong password, and different response times because only the real user triggers the slow hash.',
    },
    {
      prompt: 'Why is role "admin" rejected at sign-up?',
      answer: 'A client-sent role is a request, not a fact. Public sign-up may only create the roles it is willing to grant; admins are created out of band.',
    },
  ],
  exercises: [
    {
      title: 'Rehash on login when the cost has gone up',
      prompt:
        'Write `NeedsRehash(encoded string, want Params) bool` that reports whether a stored hash was made with weaker memory, time or thread settings than `want`. Then change `Login` so that after a successful password check it re-hashes with the current parameters when `NeedsRehash` is true and saves the new hash. Test it by logging in with a user created using cheap parameters and a service configured with stronger ones.',
      hints: [
        'Parse the parameters out of the stored string the same way `Verify` does; extract that into a helper both can use.',
        'Treat any parse failure as "needs rehash" only if the password verified; otherwise leave the user alone.',
        'The `Store` interface needs an `UpdatePasswordHash(ctx, id, hash)` method for the save step; add it to `MemStore` too.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/identity/rehash.go',
          code: `package identity

import (
	"fmt"
	"strings"
)

func paramsOf(encoded string) (Params, error) {
	parts := strings.Split(encoded, "$")
	if len(parts) != 6 || parts[1] != "argon2id" {
		return Params{}, ErrBadHash
	}
	var p Params
	if _, err := fmt.Sscanf(parts[3], "m=%d,t=%d,p=%d", &p.MemoryKiB, &p.Time, &p.Threads); err != nil {
		return Params{}, ErrBadHash
	}
	return p, nil
}

// NeedsRehash is true when the stored hash is weaker than the parameters we would use today.
func NeedsRehash(encoded string, want Params) bool {
	have, err := paramsOf(encoded)
	if err != nil {
		return true
	}
	return have.MemoryKiB < want.MemoryKiB || have.Time < want.Time || have.Threads < want.Threads
}`,
        },
        {
          lang: 'go',
          file: 'internal/identity/rehash_test.go',
          code: `package identity

import "testing"

func TestNeedsRehash(t *testing.T) {
	weak, _ := HashWith("pw", Params{Time: 1, MemoryKiB: 8, Threads: 1, KeyLen: 32})
	strong := Params{Time: 2, MemoryKiB: 64, Threads: 1, KeyLen: 32}
	if !NeedsRehash(weak, strong) {
		t.Fatal("a weaker hash should be flagged")
	}
	same, _ := HashWith("pw", strong)
	if NeedsRehash(same, strong) {
		t.Fatal("a hash made with today's settings should not be flagged")
	}
}`,
        },
      ],
      explanation:
        'The parameters live in the string, so the check needs no extra column. Because you only re-hash after a successful Verify, you have the plain password in hand at exactly the one moment you can safely upgrade it.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'Register and login endpoints in your own marketplace that store argon2id hashes, return one identical error for unknown email and wrong password, reject admin sign-up, and pass tests including the timing-safe dummy hash.',
    minutes: 75,
    steps: [
      'Create `internal/identity` with `Hash`, `HashWith` and `Verify`, and a test that the same password hashes differently twice and that a malformed hash returns `ErrBadHash`.',
      'Add the `Store` interface with an in-memory implementation, then `Service.Register` and `Service.Login` with the dummy-hash behaviour.',
      'Expose `POST /auth/register` and `POST /auth/login` with a one megabyte body limit and unknown-field rejection, and test the status codes 201, 409, 401, 422 and 400.',
      'Benchmark `Hash` on your machine with `go test -bench` and write down the milliseconds; decide whether your parameters are in the 20 to 100 ms range.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Your database leaks. Which storage choice gives the user the best protection?',
      [
        'SHA-256 of the password with a fixed global pepper string',
        'argon2id of the password with a random per-user salt',
        'AES encryption of the password under a key in the code',
        'Base64 of the password with the user id appended to it',
      ],
      1,
      'A slow memory-hard hash with a unique salt makes each guess expensive and each hash unique. The others are fast, reversible or both.',
    ),
    q(
      undefined,
      'Why does Login verify against a dummy hash when the email is unknown?',
      [
        'To make the response time the same as for a known email',
        'To pre-warm the argon2 memory buffers for later requests',
        'To count failed attempts for the unknown account later on',
        'To avoid a nil pointer when reading the stored password',
      ],
      0,
      'Without it, unknown emails return instantly and known ones take about 35 ms, which reveals which accounts exist.',
    ),
    q(
      'Spot the bug',
      'What is wrong with this registration handler?',
      [
        'The password is checked for length before hashing it',
        'The role comes from the client and is trusted as sent',
        'The email is normalised before it is stored in the table',
        'The password is hashed before the user row is created',
      ],
      1,
      'A client can send role admin and become one. Public sign-up must allow only buyer and seller.',
      `func register(w http.ResponseWriter, r *http.Request) {
	var in struct{ Email, Password, Role string }
	json.NewDecoder(r.Body).Decode(&in)
	hash, _ := identity.Hash(in.Password)
	store.Create(User{Email: strings.ToLower(in.Email), PasswordHash: hash, Role: Role(in.Role)})
}`,
    ),
    q(
      undefined,
      'Which random source must generate a password salt in Go?',
      [
        'math/rand seeded with the current time in nanoseconds',
        'A hash of the username so it can be recomputed later',
        'crypto/rand, which draws from the operating system CSPRNG',
        'A constant stored in config so all users share a salt',
      ],
      2,
      'math/rand is predictable. crypto/rand is the cryptographically secure source, and the salt must be unique per user.',
    ),
    q(
      undefined,
      'You raise the argon2 memory cost next year. What lets old users still log in?',
      [
        'You keep a second table of old hashes for every user',
        'You ask every user to reset the password on release day',
        'The old parameters are stored inside each hash string',
        'Argon2 automatically detects the cost during verification',
      ],
      2,
      'Verify reads m, t and p from the stored string, so each hash is checked with the settings it was made with.',
    ),
    q(
      undefined,
      'A policy requires "at least one uppercase letter, one digit and one symbol". What does the lesson recommend instead?',
      [
        'Keep the rule because complexity beats length every time',
        'Ban password managers so users must memorise their secrets',
        'Require a minimum length and allow any characters at all',
        'Force a password change every thirty days for everyone',
      ],
      2,
      'Length is what resists guessing. Composition rules push users towards predictable substitutions, and forced rotation does the same.',
    ),
  ],
};
