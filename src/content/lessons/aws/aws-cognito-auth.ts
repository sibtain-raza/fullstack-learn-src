import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const awsCognitoAuth: LessonSource = {
  id: 'aws-cognito-auth',
  title: 'Amazon Cognito: sign-up, login and tokens',
  level: 'Advanced',
  summary:
    'Let AWS run your user accounts: user pools, app clients, the register-confirm-login flow, what is inside the access, ID and refresh tokens, groups, and the security details (no user enumeration, tokens are decoded but not trusted until verified).',
  objectives: [
    'Explain what a user pool and an app client are and what Cognito handles for you',
    'Walk the sign-up, confirmation, login and refresh flow and name the three tokens',
    'Read token claims and tell an access token from an ID token',
    'Avoid common mistakes: user enumeration, trusting decoded tokens, weak token storage',
  ],
  sections: [
    {
      heading: 'Why not build login yourself',
      paragraphs: [
        'The JWT and OAuth lessons showed how tokens work. Building a login system around them is a different matter: you must store passwords safely (slow salted hashes), enforce a password policy, send verification emails, support password reset, throttle guessing attacks, offer multi-factor authentication, manage sessions and keys, and keep all of it patched forever. Every one of those is a place to make a security mistake. **Amazon Cognito** is AWS\'s managed answer: it stores the users, hashes the passwords, runs the sign-up and verification flows, throttles attackers, issues signed tokens, and publishes the keys to verify them. Your application becomes a **client** of an identity provider rather than one. Alternatives with the same shape are Auth0, Keycloak and Okta; the ideas below carry across.',
        'Two objects matter. A **user pool** is the directory: the users, their attributes (username, email, phone), the **password policy**, whether email or phone must be verified, optional multi-factor authentication, and **groups**. An **app client** is one application allowed to talk to the pool: a web front end, a mobile app, a backend. Each app client has an id, the authentication flows it may use, token lifetimes, and (for a server-side app that can keep a secret) an optional **client secret**. Browser and mobile apps are **public clients** and have no secret, because anything shipped to a device can be extracted. Separate clients for separate apps let you restrict and revoke them independently.',
        'The emulator in this track implements Cognito\'s API faithfully enough to practise the whole flow: it enforces the password policy, issues real signed tokens, publishes a JWKS and an OpenID discovery document, and returns the same error types as AWS. Treat it as a way to learn the behaviour and write the code, and test against real Cognito before production, particularly email delivery, rate limiting and multi-factor authentication, which cannot be fully imitated.',
      ],
    },
    {
      heading: 'The flow: register, confirm, log in, refresh',
      paragraphs: [
        '**Register** with `SignUp`: send the app client id, username, password and attributes such as email. Cognito checks the password against the policy (rejecting weak ones with `InvalidPasswordException`), rejects a taken username (`UsernameExistsException`) and creates the user in an **unconfirmed** state, returning the user\'s stable id (the `sub`, a UUID that never changes even if the username or email does). **Confirm** the account: Cognito emails or texts a code and the user submits it (`ConfirmSignUp`), proving they control the address. Until then login fails with `UserNotConfirmedException`. Server-side tools and tests can confirm without a code using the admin API (`AdminConfirmSignUp`), as the lab does.',
        '**Log in** with `InitiateAuth`. The simplest flow, `USER_PASSWORD_AUTH`, sends the username and password to Cognito over TLS and returns an `AuthenticationResult` with three tokens and an expiry. (Cognito also offers `USER_SRP_AUTH`, the Secure Remote Password protocol, which proves knowledge of the password without sending it; browser and mobile SDKs use it by default. The hosted login page and the OAuth **authorization code flow with PKCE** let users sign in on a Cognito-hosted page so your app never sees the password at all, and also support social and enterprise sign-in such as Google or SAML. Prefer those for user-facing apps and use the direct password flow for first-party tools and tests.)',
        'The **three tokens** have different jobs. The **access token** is what the client sends to your APIs as `Authorization: Bearer ...`. It carries the user\'s `sub` and `username`, the `client_id`, the `scope`, the `cognito:groups` the user belongs to, `token_use: "access"`, and an expiry (`exp`), by default **one hour**. The **ID token** describes the user to the client application: `email`, `cognito:username`, groups, and the audience (`aud`, the app client id), with `token_use: "id"`. It is for the app\'s own use, for example to display the name, and **must not be sent to APIs as a credential**. The **refresh token** is long-lived (30 days by default) and can only be exchanged at Cognito for new access and ID tokens (`InitiateAuth` with the `REFRESH_TOKEN_AUTH` flow); it is never sent to your APIs. The pattern keeps the powerful credential (refresh) rarely used and the frequently used one (access) short-lived, so a leaked access token expires within the hour.',
        '**Groups** attach roles to users: add a user to the group `admins` and the `cognito:groups` claim in their **next** tokens lists it, which your API turns into permissions. Note the word "next": tokens are signed snapshots. Changing a user\'s groups does not alter tokens already issued; the old ones keep their old claims until they expire, which is one reason access tokens are short-lived. For immediate removal of access you need a revocation mechanism (Cognito can revoke refresh tokens and sign users out globally) combined with short access token lifetimes.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Login.java',
          code: `// Sign up (the user starts unconfirmed), then confirm, then log in
cognito.signUp(b -> b.clientId(clientId).username("ann").password("Passw0rdOK")
        .userAttributes(AttributeType.builder().name("email").value("ann@example.com").build()));
cognito.adminConfirmSignUp(b -> b.userPoolId(poolId).username("ann"));      // normally: the user enters the emailed code

var result = cognito.initiateAuth(b -> b.clientId(clientId).authFlow(AuthFlowType.USER_PASSWORD_AUTH)
        .authParameters(Map.of("USERNAME", "ann", "PASSWORD", "Passw0rdOK"))).authenticationResult();
String accessToken  = result.accessToken();     // send to APIs: Authorization: Bearer <token>
String idToken      = result.idToken();         // for the client app only
String refreshToken = result.refreshToken();    // exchange at Cognito for new access tokens`,
        },
      ],
    },
    {
      heading: 'Security details that bite',
      paragraphs: [
        '**Do not reveal which usernames exist.** If a wrong password gives "incorrect password" and an unknown user gives "no such user", an attacker can test thousands of names and collect the valid ones, then focus password guessing on them. Return the **same message** for both ("incorrect username or password"), and keep the timing similar. Cognito can be configured to do this for you (`PreventUserExistenceErrors`); your own wrapper should never undo it by translating the two errors into different messages. The same reasoning applies to "forgot password" ("if that address is registered, we have sent an email").',
        '**Decoding is not verifying.** A JWT\'s payload is only Base64URL-encoded JSON that anyone can read, and anyone can **write**: the lab shows you can forge a token whose payload says `"cognito:groups": ["admins"]` in two lines. Only the **signature** proves Cognito issued it. Reading claims without verifying is fine for debugging and for the front end to show the user\'s name; it is never acceptable for a security decision. The next lesson shows what an API must verify.',
        '**Where the browser keeps tokens** matters. Tokens in `localStorage` can be stolen by any script on the page (cross-site scripting). Storing them in `HttpOnly`, `Secure`, `SameSite` cookies keeps scripts away from them, at the price of needing CSRF protection for cookie-authenticated requests. Many production setups put a small backend in front of the front end that holds the tokens (the **backend for frontend** pattern) so the browser never sees them. Whatever you choose, keep access tokens short-lived, treat refresh tokens as passwords, use HTTPS everywhere, and enable **multi-factor authentication** for privileged users. Finally, never log tokens, and remember that a token in a URL ends up in browser history and server logs.',
      ],
      walkthrough: {
        title: 'From sign-up to a refreshed session',
        steps: [
          '**Register**: Ann signs up with the username `ann`, an email and the password `Passw0rdOK`. Cognito accepts it (the password meets the policy of 8 characters with upper case, lower case and a digit), creates an **unconfirmed** user and returns her `sub`. A second sign-up as `ann` fails with `UsernameExistsException`; `short1A` as a password fails with `InvalidPasswordException`.',
          '**Early login**: she tries to log in straight away and gets `UserNotConfirmedException`. The app shows "check your email for the code".',
          '**Confirm**: Ann submits the emailed code. (In the lab, `adminConfirmSignUp` does this without a code.) She is now confirmed.',
          '**Login**: `InitiateAuth` with her username and password returns an access token (1 hour), an ID token and a refresh token. The app keeps them and shows "Hello ann" from the ID token\'s claims.',
          '**Use**: the app calls `GET /api/me` with `Authorization: Bearer <access token>`. After 55 minutes the token is about to expire.',
          '**Refresh**: the app calls `InitiateAuth` with `REFRESH_TOKEN_AUTH` and the refresh token, and gets a fresh access and ID token with no password prompt. Ann stays signed in for as long as the refresh token lives. An admin adds her to the `admins` group; her **old** access token does not change, and the **next** one carries `cognito:groups: ["admins"]`.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'A token you can read is not a token you can trust',
        body: 'Anyone can decode a JWT, and anyone can write one that decodes to whatever they like. Only a verified signature, from the right issuer, with the right audience and expiry, makes the claims believable.',
      },
    },
  ],
  takeaways: [
    'Cognito manages the user directory, password hashing, verification, throttling and token issuing; your app becomes a client of it.',
    'A user pool holds users, policy and groups; an app client is one application\'s access, public (no secret) for browsers and mobile.',
    'Flow: sign up (unconfirmed), confirm with a code, log in (InitiateAuth), refresh with the refresh token.',
    'Access token goes to APIs, ID token is for the client app, refresh token only goes back to Cognito.',
    'Groups appear in the cognito:groups claim at the next login; issued tokens are snapshots that keep old claims until they expire.',
    'Give identical errors for wrong password and unknown user; decoding a JWT is not verifying it; keep tokens out of scripts\' reach.',
  ],
  exercises: [
    {
      title: 'Review a login page',
      prompt:
        'A team\'s single-page app signs users in with Cognito. Reviewers find: it stores all three tokens in localStorage; it sends the ID token to the API; the login form says "no such user" for unknown names and "wrong password" for bad passwords; it decodes the access token in the browser to decide whether to show the admin menu and the API trusts a "role" field the front end puts in a request header; and refresh tokens last 10 years. List the problems and a fix for each, then run the lab.',
      hints: [
        'Which of these lets a script on the page steal a credential?',
        'Which token is meant for APIs?',
        'What does the API actually need to check?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `1. Tokens in localStorage: any XSS steals them. Use HttpOnly+Secure+SameSite cookies or a backend-for-frontend that holds tokens; short access tokens.
2. ID token sent to the API: it is for the client app. The API must accept only access tokens (token_use = access) from the right app client.
3. Different messages for unknown user and wrong password: user enumeration. Same message and similar timing for both.
4. Admin menu from the decoded token is only a UI hint; that is fine to show, but the API must authorise using the VERIFIED token's groups.
   A role sent in a header is attacker-controlled and must never be trusted.
5. 10 year refresh tokens: a stolen one works for a decade. Use a bounded lifetime (days to weeks), rotation, and revoke on sign-out or compromise.`,
        },
      ],
      explanation:
        'Almost every item is the same mistake in a different place: treating something the client controls as if the server had verified it.',
    },
  ],
  lab: {
    module: 'aws',
    needs: 'docker-floci',
    goal: 'A Cognito authentication service against the emulator: register with password policy errors, confirm, log in for access, ID and refresh tokens, refresh without a password, add users to groups, and read (but not trust) token claims, with identical errors for unknown users and wrong passwords.',
    minutes: 50,
    steps: [
      'Start the emulator and run `./lab aws-cognito-auth`. The test class creates a user pool with a password policy and an app client, and deletes the pool afterwards.',
      '`register` calls `SignUp` and returns the user\'s `sub`; translate `UsernameExistsException` to `UserExistsException` and `InvalidPasswordException` to `WeakPasswordException`. `confirm` uses `AdminConfirmSignUp`.',
      '`login` uses `InitiateAuth` with `USER_PASSWORD_AUTH`. An unconfirmed user gives `NotConfirmedException`; a wrong password and an unknown user must give the same `BadCredentialsException` message. `refresh` uses the `REFRESH_TOKEN_AUTH` flow and returns the refresh token you passed in.',
      '`addToGroup` creates the group if needed and adds the user (it shows in the next login\'s `cognito:groups` claim). `claimsOf(jwt)` Base64URL-decodes the middle part of a token into a Map; a test forges a token to show why decoding proves nothing.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'Which token should a browser app send to your API in the Authorization header?',
      [
        'The ID token',
        'The access token',
        'The refresh token',
        'The user\'s password',
      ],
      1,
      'The access token is meant for resource servers: it has the scope, client id and groups the API needs. The ID token describes the user to the client app, and the refresh token only goes back to Cognito.',
    ),
    q(
      'Spot the bug',
      'A security review says the login endpoint helps attackers build a list of valid usernames. Why?',
      [
        'It uses USER_PASSWORD_AUTH',
        'It reports different errors per case',
        'It returns the token expiry time',
        'It requires a confirmed account',
      ],
      1,
      'Different messages for "no such user" and "wrong password" let an attacker test names and collect the valid ones. Return one identical message for both cases.',
      `try { return cognito.initiateAuth(request); }
catch (UserNotFoundException e)  { throw new LoginException("no such user"); }
catch (NotAuthorizedException e) { throw new LoginException("wrong password"); }`,
    ),
    q(
      'Predict the output',
      'A user is added to the group admins at 10:00. Their access token was issued at 09:50 with a one-hour lifetime. Which statement is true at 10:05?',
      [
        'The old token lists admins',
        'The old token has no admins group',
        'The old token is now invalid',
        'Cognito edits tokens already issued',
      ],
      1,
      'Tokens are signed snapshots and cannot change after issue. The group appears in tokens issued after the change, so the old token still has its old claims until it expires.',
    ),
    q(
      undefined,
      'Why are browser and mobile apps configured as public clients without a client secret?',
      [
        'Secrets slow down every login',
        'A shipped secret can be extracted',
        'Cognito forbids secrets entirely',
        'Tokens already contain a secret',
      ],
      1,
      'Anything shipped to a browser or device can be inspected, so a secret there is not secret. Public clients rely on PKCE and short-lived tokens instead.',
    ),
    q(
      undefined,
      'What does decoding a JWT\'s payload prove about who issued it?',
      [
        'That Cognito signed it',
        'Nothing at all',
        'That it has not expired',
        'That the user is an admin',
      ],
      1,
      'The payload is just Base64URL-encoded JSON that anyone can read or write. Only verifying the signature against the issuer\'s published keys shows who issued the token.',
    ),
  ],
  recall: [
    {
      prompt: 'Explain user pools, app clients and what Cognito handles for you.',
      answer:
        'A user pool is the directory (users, attributes, password policy, verification, MFA, groups); an app client is one application\'s access with its allowed flows and token lifetimes, public (no secret) for browsers and mobile. Cognito stores and hashes passwords, runs sign-up and verification, throttles attacks, issues signed tokens and publishes the keys (JWKS), so you avoid building and maintaining login yourself.',
    },
    {
      prompt: 'Describe the sign-up to refresh flow and the three tokens.',
      answer:
        'SignUp creates an unconfirmed user (password policy checked, sub returned); a code confirms it; InitiateAuth (USER_PASSWORD_AUTH, or SRP / hosted UI with PKCE) returns tokens. The access token goes to APIs (sub, username, client_id, scope, groups, token_use access, exp about 1 hour); the ID token describes the user to the app (email, aud) and is not an API credential; the refresh token (about 30 days) is exchanged at Cognito for new tokens.',
    },
    {
      prompt: 'List the security rules for login and tokens.',
      answer:
        'Same error for wrong password and unknown user (no enumeration); decoding a JWT is not verifying it, so never decide from an unverified token; tokens issued are snapshots (group changes appear at the next login), so keep access tokens short-lived and revoke refresh tokens when needed; keep tokens out of script reach (HttpOnly cookies or a backend for frontend), use HTTPS, MFA for privileged users, and never log tokens.',
    },
  ],
};
