import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const oauthOidc: LessonSource = {
  id: 'mk-oauth-oidc',
  title: 'Sign in with a provider: OAuth 2.0, OpenID Connect, state and PKCE',
  level: 'Intermediate',
  summary:
    'Add "Sign in with Google"-style login to the marketplace: what OAuth 2.0 and OpenID Connect each do, the authorization code flow step by step, why state and PKCE exist, and how to test the whole flow against a fake provider.',
  objectives: [
    'Explain the difference between OAuth 2.0 (delegated access) and OpenID Connect (sign-in)',
    'Walk the authorization code flow and name what state and PKCE each defend against',
    'Implement the start and callback handlers with golang.org/x/oauth2',
    'Test the flow, including the failure cases, against an httptest identity provider',
  ],
  sections: [
    {
      heading: 'What OAuth and OIDC are for',
      paragraphs: [
        'Many buyers will not create yet another password. They would rather click "Continue with Google". Supporting that means letting a trusted provider authenticate the person and then telling you who it was. Two standards are involved and people mix them up constantly. **OAuth 2.0** is a framework for **delegated access**: it lets the user grant your application limited access to something that lives at the provider (their calendar, their repositories) without sharing a password. It says nothing about who the user is. **OpenID Connect (OIDC)** is a thin identity layer built on top: it adds a standard way to learn who authenticated, through an **ID token** and a **userinfo** endpoint.',
        'The practical consequence: for sign-in you use OIDC (OAuth is the transport underneath). The provider holds the password and any two-factor prompts, so those risks are not yours. You receive a verified email and an opaque subject id. You still run your own accounts and your own tokens, because roles, orders and permissions are your data. A successful provider login ends with the marketplace issuing **its own** token, exactly as the password login does.',
        'There are four actors to keep straight. The **resource owner** is the user. The **client** is your marketplace backend. The **authorization server** (Google, Auth0, Keycloak) authenticates the user and issues tokens. In our flow the marketplace is a confidential client: it can keep a client secret on the server, unlike a mobile app or a single-page app.',
      ],
    },
    {
      heading: 'The authorization code flow, with state and PKCE',
      paragraphs: [
        'The flow that every current guideline recommends is the **authorization code flow with PKCE**. The idea is that the browser only ever carries a short-lived, single-use **code**, never a token. Your server swaps the code for tokens over a direct back channel to the provider, where the browser cannot see or tamper with it.',
        'Two extra values protect the front channel, where an attacker can interfere. The **state** is a random value your server creates, remembers (in a cookie) and sends to the provider, which echoes it back on the callback. If the state that returns does not match the one you stored, the request did not start on your site, which is how **login CSRF** works: an attacker tricks the victim\'s browser into completing the attacker\'s login. **PKCE** (Proof Key for Code Exchange, pronounced "pixy") defends the code itself. Your server creates a random **verifier**, sends only its SHA-256 **challenge** at the start, and presents the verifier when swapping the code. A stolen code is useless without the verifier, so an attacker who intercepts the redirect cannot redeem it.',
      ],
      walkthrough: {
        title: 'One sign-in from click to our own token',
        steps: [
          'The browser calls `GET /auth/oidc/start`. The server creates a random `state` and a PKCE `verifier`, stores both in short-lived `HttpOnly` cookies, and redirects to the provider with `state`, the `code_challenge` (S256 of the verifier) and the requested scopes.',
          'The provider authenticates the user, who consents, and redirects the browser back to `/auth/oidc/callback?code=...&state=...`.',
          'The server compares the `state` in the URL to the cookie. A missing cookie or a mismatch ends the flow with a failure.',
          'The server calls the provider\'s token endpoint directly, sending the `code`, its client secret and the PKCE `verifier`. The provider checks that SHA-256 of the verifier equals the challenge from step one and returns an access token.',
          'The server calls the userinfo endpoint with that access token, requires `email_verified` to be true, finds or creates the local user, and issues the marketplace\'s own signed token.',
        ],
      },
      code: [
        {
          lang: 'go',
          file: 'internal/identity/oidc.go',
          code: `func (o *OIDC) Start(w http.ResponseWriter, r *http.Request) {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	state := hex.EncodeToString(b)
	verifier := oauth2.GenerateVerifier()
	http.SetCookie(w, o.cookie(stateCookie, state, 10*time.Minute))
	http.SetCookie(w, o.cookie(verifierCookie, verifier, 10*time.Minute))
	http.Redirect(w, r, o.Config.AuthCodeURL(state, oauth2.S256ChallengeOption(verifier)), http.StatusFound)
}

func (o *OIDC) Callback(r *http.Request) (string, error) {
	sc, err := r.Cookie(stateCookie)
	if err != nil || sc.Value == "" || sc.Value != r.URL.Query().Get("state") {
		return "", ErrOIDC // the request did not start here
	}
	vc, err := r.Cookie(verifierCookie)
	if err != nil {
		return "", ErrOIDC
	}
	tok, err := o.Config.Exchange(r.Context(), r.URL.Query().Get("code"), oauth2.VerifierOption(vc.Value))
	if err != nil {
		return "", ErrOIDC
	}
	// ...fetch userinfo, require email_verified, find or create the user, issue our token
}`,
        },
      ],
    },
    {
      heading: 'Details that decide whether it is safe',
      paragraphs: [
        '**Verify the email claim.** Only trust an email the provider marks `email_verified: true`. If you match or create accounts by an unverified email, anyone can register that address at a lax provider and take over the real owner\'s marketplace account. The same logic means you should be careful about **linking**: if a password account already exists for an email, signing in with a verified provider email for the same address can reasonably sign into that account, but never create a second account silently, and consider asking for the password once before linking.',
        '**Validate the ID token properly in production.** Our code reads the userinfo endpoint, which is simple and sound because the access token came straight from the token endpoint over TLS. If you instead consume the ID token, you must verify its signature against the provider\'s published keys (JWKS), and check `iss`, `aud`, `exp` and the `nonce`. Libraries such as `coreos/go-oidc` do this; hand-rolled checks usually miss one.',
        '**Cookies and redirects.** The state and verifier cookies are `HttpOnly`, `SameSite=Lax` (they must survive the top-level redirect back from the provider) and `Secure` behind HTTPS, with a short life of ten minutes. Register the exact redirect URL with the provider and never accept a redirect target from the query string, or you create an open redirect.',
        '**Test it without a real provider.** The tests spin up an `httptest` server that plays the provider: it serves `/token` (checking the code and that a verifier arrived) and `/userinfo`. That lets you assert every failure: a wrong state, missing cookies, a bad code, an unverified email, and that signing in twice reuses the same user. A flow you cannot test offline is a flow you will not change safely.',
      ],
      callout: {
        tone: 'tip',
        title: 'Do not store the provider\'s access token unless you need it',
        body: 'We only need the identity, so the access token is used once for the userinfo call and then discarded. Keeping tokens you do not need makes a database leak worse and gives you refresh logic to maintain for no benefit.',
      },
    },
  ],
  takeaways: [
    'OAuth 2.0 is delegated access; OpenID Connect adds identity on top, and sign-in is an OIDC job.',
    'The authorization code flow keeps tokens off the browser: only a short-lived code travels, and the server redeems it on a back channel.',
    'State defends against login CSRF by tying the callback to the request that started it; PKCE makes a stolen code unredeemable.',
    'Trust only a verified email, never create duplicate accounts silently, and issue your own token after provider login.',
    'Test the flow against an httptest fake provider so every failure path is covered without network access.',
  ],
  recall: [
    {
      prompt: 'What is the difference between OAuth 2.0 and OpenID Connect?',
      answer: 'OAuth 2.0 delegates access to resources without sharing a password and says nothing about identity. OIDC adds an ID token and userinfo so a client learns who signed in.',
    },
    {
      prompt: 'What attack does the state parameter prevent?',
      answer: 'Login CSRF: an attacker getting the victim\'s browser to complete the attacker\'s login. State ties the callback to a request that started on your site.',
    },
    {
      prompt: 'What does PKCE protect against?',
      answer: 'A stolen authorization code. The code can only be redeemed with the secret verifier whose hash was sent at the start, which the attacker does not have.',
    },
    {
      prompt: 'Why check email_verified before creating an account?',
      answer: 'Otherwise someone could claim another person\'s address at a lax provider and take over that person\'s account on your site.',
    },
  ],
  exercises: [
    {
      title: 'Prove that PKCE is enforced',
      prompt:
        'Extend the fake provider so that `/auth` records the `code_challenge` it receives and `/token` rejects the exchange unless SHA-256 of the `code_verifier`, base64url-encoded without padding, equals that challenge. Write a test that the happy path still passes and that a callback whose verifier cookie has been replaced with a different value fails.',
      hints: [
        'S256 means `base64.RawURLEncoding.EncodeToString(sha256.Sum256([]byte(verifier))[:])`.',
        'Have the test read the challenge from the redirect URL returned by `Start` and register it with the fake provider before calling the callback.',
        'Replace the cookie value in the test by building the callback request with your own `http.Cookie`.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/identity/pkce_test.go',
          code: `func s256(verifier string) string {
	sum := sha256.Sum256([]byte(verifier))
	return base64.RawURLEncoding.EncodeToString(sum[:])
}

// In the fake provider's /token handler, refuse a verifier that does not hash to the stored challenge:
//   if challenge != "" && s256(r.Form.Get("code_verifier")) != challenge {
//       http.Error(w, \`{"error":"invalid_grant"}\`, http.StatusBadRequest)
//       return
//   }

func TestSwappedVerifierFails(t *testing.T) {
	provider, setChallenge := fakeProviderPKCE(t, true)
	o := newOIDC(provider)

	rec := httptest.NewRecorder()
	o.Start(rec, httptest.NewRequest(http.MethodGet, "/auth/oidc/start", nil))
	loc, _ := url.Parse(rec.Header().Get("Location"))
	setChallenge(loc.Query().Get("code_challenge"))
	state := loc.Query().Get("state")
	cookies := rec.Result().Cookies()

	if _, err := callback(o, cookies, state, "good-code"); err != nil {
		t.Fatalf("matching verifier should pass: %v", err)
	}
	for i, c := range cookies {
		if c.Name == verifierCookie {
			cookies[i] = &http.Cookie{Name: verifierCookie, Value: "a-different-verifier-value-0123456789abcdef"}
		}
	}
	if _, err := callback(o, cookies, state, "good-code"); err == nil {
		t.Fatal("a verifier that does not match the challenge must be refused")
	}
}`,
        },
      ],
      explanation:
        'The provider, not your code, performs the check: it hashes the verifier it receives and compares it with the challenge it stored. That is why a thief who steals only the code cannot redeem it.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A working sign-in-with-provider flow in your marketplace, tested against an httptest provider for the happy path, a wrong state, missing cookies, a bad code and an unverified email.',
    minutes: 90,
    steps: [
      'Add `golang.org/x/oauth2`, create the `OIDC` type with `Start` and `Callback`, and expose `/auth/oidc/start` and `/auth/oidc/callback` on the router.',
      'Write the fake provider with `/token` and `/userinfo` using `httptest`, and the helper that runs `Start` and returns the cookies and the state.',
      'Write the five tests: happy path creating the user once, wrong state, no cookies, bad code, unverified email.',
      'Register a real application with a provider of your choice, run the flow in a browser against `localhost`, and note which redirect URL and scopes you registered.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A callback arrives with state=abc but the state cookie holds xyz. What should the server do?',
      [
        'Reject the sign-in, because it did not start on this site',
        'Accept it, because the authorization code looks valid anyway',
        'Retry the code exchange with the cookie value instead of it',
        'Redirect to the provider again with the same state string',
      ],
      0,
      'A mismatch is exactly the login CSRF pattern the state value exists to catch.',
    ),
    q(
      undefined,
      'An attacker intercepts the redirect and steals the authorization code. What stops them from redeeming it?',
      [
        'The code is encrypted so only the server can read it',
        'The state cookie that is stored in their own browser',
        'The short TLS session on the provider\'s login screen',
        'PKCE, since they lack the verifier behind the challenge',
      ],
      3,
      'The token endpoint requires the code_verifier whose S256 hash matches the challenge sent at the start. Only the original server has it.',
    ),
    q(
      undefined,
      'Which statement about OAuth 2.0 and OpenID Connect is correct?',
      [
        'OAuth 2.0 defines the ID token, and OIDC defines access tokens',
        'OIDC adds identity on top of OAuth 2.0, which only delegates access',
        'They are two names for one protocol with the same specification',
        'OIDC replaces OAuth entirely and does not use any authorization codes',
      ],
      1,
      'OAuth grants access to resources; OIDC layers a standard sign-in (ID token, userinfo) on it.',
    ),
    q(
      'Spot the bug',
      'What is the account-takeover risk in this callback code?',
      [
        'The code does not store the provider access token for later',
        'The email is trusted without checking the verified claim',
        'The user is created with a role of buyer by default now',
        'The userinfo request is made over a client with a context',
      ],
      1,
      'If email_verified is not required, someone can register another person\'s address at a lax provider and sign into that person\'s account.',
      `var info struct{ Email string \`json:"email"\` }
json.NewDecoder(res.Body).Decode(&info)
u, err := store.ByEmail(ctx, info.Email)
if errors.Is(err, ErrNotFound) {
	u, _ = store.Create(ctx, User{Email: info.Email, Role: Buyer})
}
return signer.Issue(u.ID, string(u.Role))`,
    ),
    q(
      undefined,
      'After a successful provider login, what does the marketplace return to the client?',
      [
        'The provider\'s access token, so calls can go direct to it',
        'The authorization code, so the client can redeem it again',
        'Its own signed token, the same kind as a password login',
        'Nothing, because the provider already set a cookie for us',
      ],
      2,
      'Roles, orders and permissions are the marketplace\'s data, so it issues its own token and does not depend on the provider\'s afterwards.',
    ),
    q(
      undefined,
      'Why are the state and verifier cookies SameSite=Lax rather than Strict?',
      [
        'Strict cookies cannot be set on a redirect response at all',
        'Lax cookies are encrypted by the browser while Strict are not',
        'The cookies must be sent when the provider redirects back',
        'Lax is required for any cookie that has the HttpOnly flag',
      ],
      2,
      'The callback is a cross-site top-level navigation from the provider. Strict would omit the cookies, so the state check would always fail.',
    ),
  ],
};
