import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const webSecurity: LessonSource = {
  id: 'web-security',
  title: 'Web security: HTTPS, hashing, CORS, CSP and the OWASP list',
  level: 'Intermediate',
  summary:
    'What TLS gives you, why passwords need slow salted hashes, what the browser protections actually protect, and the vulnerability classes behind most real breaches: broken access control, injection, XSS and unsafe file or redirect handling. Each is shown as the bug and its fix.',
  objectives: [
    'Explain what HTTPS provides, and store passwords with a salted, deliberately slow hash',
    'Configure CORS correctly and say what it does and does not protect',
    'Recognise injection, XSS, open redirect, path traversal and broken access control in code and fix each',
  ],
  sections: [
    {
      heading: 'Assume the request is hostile',
      paragraphs: [
        'The first lesson of this path said every request is untrusted input. Security is what follows from taking that seriously. Almost every real breach comes from a short list of mistakes that were known for years, and the **OWASP Top 10** ranks them. In its current form the list begins with **broken access control** (a user can reach what they should not), then cryptographic failures, **injection**, insecure design, security misconfiguration, vulnerable and outdated components, authentication failures, integrity failures, logging and monitoring failures, and server-side request forgery.',
        'This lesson goes through the ones a backend developer controls directly. For each, the pattern is the same: a way for attacker-supplied data to be treated as something more than data, and a fix that keeps data as data.',
      ],
    },
    {
      heading: 'HTTPS, and passwords',
      paragraphs: [
        '**TLS**, the S in HTTPS, gives three things: **confidentiality** (nobody on the path can read the traffic), **integrity** (nobody can alter it undetected) and **server authentication** (a certificate proves that you reached the real domain). Use TLS 1.2 or 1.3, obtain certificates automatically (Let\'s Encrypt, or your platform), and send the `Strict-Transport-Security` header (**HSTS**) so browsers refuse to use plain HTTP for your domain at all. As the proxy lesson showed, TLS usually ends at the proxy, so keep the network between it and your application private.',
        '**Passwords** are where developers most often fail the users who trusted them. You must never store a password, and never store a plain fast hash of one. MD5 and SHA-256 are designed to be **fast**, and fast is the problem: an attacker who steals the table can test billions of guesses a second with a graphics card, and common passwords fall in minutes. Two properties turn a hash into a password hash.',
        'A **salt** is a random value, unique per user, stored beside the hash and mixed into it. Two users with the same password then have different hashes, and the attacker cannot test one guess against every user at once or use precomputed tables. A **work factor** makes each hash deliberately expensive: tens of milliseconds, imperceptible for one login and crippling at billions of guesses. Algorithms built this way are **bcrypt**, **scrypt** and **Argon2**, and PBKDF2 with a high iteration count. In Spring you never write this yourself: `PasswordEncoder` with `BCryptPasswordEncoder` or Argon2 does it, and `DelegatingPasswordEncoder` stores the algorithm name in the hash so you can upgrade later.',
        'The stored value should carry everything needed to verify it: algorithm, work factor, salt and hash, as in `pbkdf2$120000$<salt>$<hash>`. Verification recomputes the hash with the stored salt and compares in **constant time**, so that how long the comparison takes does not reveal how many leading bytes matched. And because hardware improves, a good store notices when a hash was made with an old work factor and **rehashes at the next successful login**.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Passwords.java',
          code: `// Spring: the right way
PasswordEncoder encoder = PasswordEncoderFactories.createDelegatingPasswordEncoder();
String stored = encoder.encode(rawPassword);          // {bcrypt}$2a$10$... : salt and cost included
boolean ok = encoder.matches(rawPassword, stored);

// What it does underneath (the lab does this with the JDK's PBKDF2):
byte[] salt = new SecureRandom().generateSeed(16);
byte[] hash = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
        .generateSecret(new PBEKeySpec(password, salt, 120_000, 256)).getEncoded();`,
        },
      ],
    },
    {
      heading: 'Browser protections: CORS, CSP and cookies',
      paragraphs: [
        'The browser enforces the **same-origin policy**: a page from `https://shop.example` may not read responses from `https://api.other.example` unless that server agrees. **CORS** is how the server agrees. It answers with `Access-Control-Allow-Origin` naming the origin allowed to read the response; for requests that could change something, the browser first sends a **preflight** `OPTIONS` request asking whether the real request is permitted. List the exact origins you trust. Never combine `*` with credentials, and never reflect whatever `Origin` header arrives, which is the same as allowing everyone.',
        'Understand what CORS is **not**. It is enforced by the browser, on behalf of the user. `curl` ignores it entirely. It does not stop anyone calling your API from a script, so it is not authorisation, and it does not protect your server. What it prevents is a malicious page in a victim\'s browser **reading** your API\'s responses using the victim\'s logged-in cookies.',
        '**Content-Security-Policy (CSP)** is a response header telling the browser which sources of scripts, styles and frames the page may use. A strict policy (`script-src \'self\'`) turns many cross-site scripting bugs into harmless errors, because injected inline script simply does not run. Also set `X-Content-Type-Options: nosniff`, and `X-Frame-Options` or `frame-ancestors` against clickjacking. Spring Security sends sensible defaults for most of these.',
        'For cookies: `HttpOnly` stops scripts reading it, `Secure` restricts it to HTTPS, and `SameSite=Lax` or `Strict` stops the browser attaching it to most cross-site requests, which is your main defence against **CSRF** (a malicious site making the victim\'s browser submit a request to yours). Token-based APIs that use the `Authorization` header are not vulnerable to CSRF, because the browser never attaches that header by itself.',
      ],
    },
    {
      heading: 'Injection and cross-site scripting',
      paragraphs: [
        '**Injection** happens when untrusted input is joined into a command or query as text, so the interpreter cannot tell your instructions from the attacker\'s. **SQL injection** is the classic: concatenating a request value into SQL lets `\' OR \'1\'=\'1` rewrite the query. The fix is never to build queries from strings. Use **parameters**: `jdbc.query("... WHERE email = ?", email)`, or Spring Data and JPQL named parameters. The value then travels separately and is never parsed as SQL, whatever characters it contains. The same principle applies to shell commands (pass an argument array, never a concatenated string), LDAP, and templating.',
        '**Cross-site scripting (XSS)** is injection into HTML. If your server (or your frontend) puts user-supplied text into a page without encoding it, a name like `<script>stealCookie()</script>` runs in other users\' browsers with your site\'s privileges. The fix is **output encoding** for the context where the text lands: `&lt;` for `<` in HTML, quotes escaped in attributes. Modern frontend frameworks do this by default, and the danger is the escape hatches (`dangerouslySetInnerHTML`, `v-html`, raw template output). For an API that returns JSON, make sure the content type is `application/json` so a browser never treats a response as HTML.',
        '**Mass assignment** deserves a mention here as well, from the layering lesson: binding a request body straight onto an entity lets a caller set `role` or `ownerId`. Accept a request DTO with only the fields a client may set.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Injection.java',
          code: `// VULNERABLE: the email "x' OR '1'='1" turns this into "match every row"
jdbc.query("SELECT * FROM users WHERE email = '" + email + "'", mapper);

// SAFE: the value is bound as a parameter and is never parsed as SQL
jdbc.query("SELECT * FROM users WHERE email = ?", mapper, email);

// Output encoding for HTML: "<b>" becomes "&lt;b&gt;" and shows as text
String safe = HtmlUtils.htmlEscape(userComment);`,
        },
      ],
      walkthrough: {
        title: 'What the database sees: concatenated versus bound',
        steps: [
          'The login form sends `email = x\' OR \'1\'=\'1`. A careless developer has built the query by gluing that text into the SQL string.',
          'The database receives one string: `SELECT * FROM users WHERE email = \'x\' OR \'1\'=\'1\'`. It parses the whole thing as SQL, because it cannot know which characters came from the developer and which from the user.',
          'The quote in the input closed the string literal early, and `OR \'1\'=\'1\'` is now part of the **query logic**. The condition is true for every row, so every user is returned.',
          'With a parameter, the application sends two separate things: the SQL text `SELECT * FROM users WHERE email = ?` and the value as data.',
          'The database parses and plans the SQL **before** it sees the value. The value is then compared as a plain string, quote marks included, against the email column. It matches nobody.',
          'The attacker\'s characters never had a chance to become SQL. That is the whole defence: the structure of the command is fixed first, and untrusted values fill slots in it afterwards.',
        ],
      },
    },
    {
      heading: 'Access control, redirects and files',
      paragraphs: [
        '**Broken access control** is first on the list because it is the easiest bug to write and the hardest to notice. A user is logged in, so a check passes, but nobody checked that **this order belongs to this user**. The classic form is an **insecure direct object reference**: `GET /orders/1001` returns order 1001 to anyone who is authenticated, and changing the number walks through everybody\'s orders. The fix is to authorise every object access: look the order up **by id and owner** (`findByIdAndOwnerId(id, currentUserId)`), take the owner from the authenticated principal and never from the request, and answer `404` for something that is not theirs so that existence is not revealed. Enforce it in the service, so it applies to every caller, not only to the HTTP endpoint.',
        '**Open redirect.** A login page that sends the user on to `?next=<url>` afterwards is convenient, and lets an attacker mail a link on your trusted domain that bounces victims to a fake login page. Only redirect to **relative paths** on your own site, or to hosts on an explicit allow-list, and treat tricks such as `//evil.example` (a protocol-relative URL) and `/\\evil.example` as external.',
        '**Path traversal.** An endpoint that serves `files/` + a name from the request is exploited with `../../etc/passwd`. Resolve the final path, normalise it, and check that it is still **inside** the intended directory before touching it. Never trust a user-supplied filename to be a name: uploads need a generated name, a size limit and a content-type check.',
        'A few habits finish the picture. Keep dependencies updated, since "vulnerable components" is its own category and automated scanners flag known-bad versions for you. Return the same error for "no such user" and "wrong password" so login cannot be used to enumerate accounts, and rate-limit login attempts. Never log passwords, tokens or full card numbers. And keep secrets in the environment, as the configuration lesson said.',
      ],
    },
  ],
  takeaways: [
    'TLS gives confidentiality, integrity and server identity; add HSTS so browsers never fall back to HTTP.',
    'Store passwords with bcrypt, Argon2 or PBKDF2: salted, slow, constant-time compared, rehashed when the cost rises.',
    'CORS is a browser rule that stops other sites reading your responses; it is not authorisation and curl ignores it.',
    'Parameterise queries and encode output: keep data as data in SQL, shell and HTML.',
    'Authorise every object access by owner, taken from the authenticated user, in the service layer.',
    'Validate redirect targets, resolve and confine file paths, and never trust user-supplied filenames.',
  ],
  exercises: [
    {
      title: 'Find the vulnerability',
      prompt:
        'Each snippet has one security flaw. Name the vulnerability class and write the fix in one line.\n\n(a) `jdbc.query("SELECT * FROM orders WHERE customer = \'" + name + "\'")` (b) `return new String(Files.readAllBytes(Path.of("/var/exports/" + filename)));` (c) `@GetMapping("/orders/{id}") Order get(@PathVariable long id) { return orders.findById(id).orElseThrow(); }` (d) `response.sendRedirect(request.getParameter("next"));` (e) `String hash = DigestUtils.md5Hex(password);` (f) `out.write("<p>Hello " + request.getParameter("name") + "</p>");`',
      hints: [
        'In each, ask what a hostile value in the user-controlled part would do.',
        'For (c), what stops user A requesting user B\'s order id?',
        'For (e), what is wrong with using a fast hash for passwords?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) SQL injection.          Use a bound parameter: "... WHERE customer = ?" with name as the argument.
(b) Path traversal.         Resolve and normalise the path, check it starts with the exports directory.
(c) Broken access control.  findByIdAndOwnerId(id, currentUser.id()), 404 when it is not theirs.
(d) Open redirect.          Only allow relative paths on this site, or an allow-list of hosts.
(e) Weak password storage.  Use bcrypt/Argon2/PBKDF2 with a per-user salt and a work factor.
(f) Cross-site scripting.   HTML-encode the value (HtmlUtils.htmlEscape) before writing it into the page.`,
        },
      ],
      explanation:
        'Five of the six are one idea: user input reaching an interpreter (SQL, the file system, a redirect, HTML) as something other than plain data. The sixth, (c), is about forgetting to ask whose data it is.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'Five defensive building blocks pass attack tests: a salted PBKDF2 password hasher, an HTML escaper, a redirect validator, a CORS origin policy and a file-path guard.',
    minutes: 50,
    steps: [
      'Run `./lab web-security`. Each class has a "what the attacker tries" test next to the correct-behaviour test.',
      '`PasswordHasher`: random 16-byte salt, PBKDF2-HMAC-SHA256 with 120,000 iterations, stored as `pbkdf2$iterations$salt$hash` (Base64). `verify` recomputes with the stored salt and compares in constant time; `needsRehash` is true when the stored iteration count is below the current one.',
      '`HtmlEscaper.escape`: encode `&`, `<`, `>`, `"` and `\'`. Order matters: do `&` first, or you escape your own output.',
      '`RedirectValidator.isSafe`: accept only paths that begin with a single `/`. Reject `//host`, `/\\host`, absolute URLs, anything with a scheme, and control characters.',
      '`CorsPolicy.allowOrigin`: return the origin only when it is on the allow-list, exactly; never `*` and never a reflected unknown origin. `PathGuard.resolve` confines a user path inside a base directory.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'A user submits the email `x\' OR \'1\'=\'1`. What happens with this code?',
      [
        'The query returns every user row',
        'The driver rejects the quote mark',
        'Only an empty result comes back',
        'Hibernate escapes the value for you',
      ],
      0,
      'The value is concatenated into the SQL text, so the quote ends the string and `OR \'1\'=\'1\'` makes the condition always true. Bind it as a parameter (`WHERE email = ?`) instead.',
      `String sql = "SELECT * FROM users WHERE email = '" + email + "'";
return jdbc.query(sql, mapper);`,
    ),
    q(
      'Spot the bug',
      'A signed-in customer changes `/orders/1001` to `/orders/1002` and sees another customer\'s order. Which flaw is this?',
      [
        'Cross-site request forgery',
        'Broken access control',
        'Insufficient TLS version',
        'Weak password hashing',
      ],
      1,
      'The endpoint authenticates the caller but never checks that the order belongs to them (an insecure direct object reference). Look orders up by id and owner, with the owner taken from the authenticated user.',
    ),
    q(
      'Which is better',
      'You store passwords. Which scheme is correct?',
      [
        'SHA-256 of the password alone',
        'MD5 with a shared secret key',
        'Encrypt with AES, keep the key',
        'bcrypt with a per-user salt',
      ],
      3,
      'Password hashes must be salted and slow. bcrypt (or Argon2, or PBKDF2 with many iterations) is built for it. A fast hash can be tested billions of times a second after a breach, and encryption is reversible.',
    ),
    q(
      undefined,
      'What does a CORS configuration of `Access-Control-Allow-Origin: *` with credentials, or one that reflects any Origin, allow?',
      [
        'Only requests that use HTTPS',
        'Any site\'s scripts to read responses',
        'Servers to ignore the same-origin rule',
        'Faster preflight request handling',
      ],
      1,
      'It tells browsers that any origin may read the response, including one carrying the user\'s cookies. List the exact origins you trust. CORS does not stop non-browser clients.',
    ),
    q(
      'Predict the output',
      'The check is `next.startsWith("/")`. Which value passes it but still sends the user to another site?',
      ['`/account`', '`//evil.example/login`', '`https://evil.example`', '`account`'],
      1,
      'A URL beginning with two slashes is protocol-relative, so browsers treat `//evil.example` as another host. Accept a single leading `/` not followed by `/` or a backslash.',
      `if (next.startsWith("/")) {
    response.sendRedirect(next);
}`,
    ),
  ],
  recall: [
    {
      prompt: 'Why is SHA-256 unsuitable for passwords, and what do a salt and a work factor add?',
      answer:
        'It is fast, so after a breach an attacker can test billions of guesses per second. A per-user random salt makes identical passwords hash differently and defeats precomputed tables and testing one guess against all users. A work factor makes every hash deliberately expensive. Use bcrypt, Argon2, scrypt or PBKDF2 with many iterations, compare in constant time, and rehash when the cost is raised.',
    },
    {
      prompt: 'What does CORS protect, what does it not, and how should it be configured?',
      answer:
        'It stops a page on one origin reading responses from another origin in the user\'s browser, using that user\'s credentials. It does not stop curl or scripts, so it is not authorisation. Allow exact, listed origins; never `*` with credentials and never reflect the Origin header.',
    },
    {
      prompt: 'Give the cause and fix of SQL injection, XSS, insecure direct object reference and path traversal.',
      answer:
        'SQL injection: input concatenated into SQL; use bound parameters. XSS: input placed in HTML unencoded; encode output for its context and send a CSP. Insecure direct object reference: object accessed by id without an ownership check; look it up by id and authenticated owner, in the service. Path traversal: `../` in a file name; resolve and normalise the path and confirm it stays inside the base directory.',
    },
  ],
};
