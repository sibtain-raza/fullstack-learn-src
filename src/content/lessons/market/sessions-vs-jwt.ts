import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const sessionsVsJwt: LessonSource = {
  id: 'mk-sessions-vs-jwt',
  title: 'Sessions or JWTs: issuing, verifying and expiring tokens by hand',
  level: 'Intermediate',
  summary:
    'Compare server-side sessions with signed tokens, then build an HS256 token signer from the standard library so you know exactly what a JWT is, what it proves, and the mistakes (alg none, no expiry, secrets in the payload) that break it.',
  objectives: [
    'Compare server-side sessions and signed tokens on revocation, scale and storage',
    'Build and verify an HS256 JWT with only crypto/hmac and encoding/json',
    'Reject tampered, foreign, expired and alg-none tokens, and test each case',
    'Choose a token lifetime and a revocation strategy that match the marketplace risks',
  ],
  sections: [
    {
      heading: 'Two ways to remember who is calling',
      paragraphs: [
        'HTTP is stateless: each request arrives with no memory of the last. After a successful login the server has to give the client something it can present on later requests to prove "I am user 42". There are two families of answer, and the choice shapes the rest of the system.',
        'A **server-side session** gives the client a random, meaningless identifier (a session id) and keeps the real data on the server, in memory, Redis or a database, under that key. Every request looks the id up. The strengths are simple and strong: you can **revoke** a session instantly by deleting the row, the data can be as large as you like, and nothing sensitive leaves the server. The cost is a lookup on every request and shared storage that every instance can reach.',
        'A **signed token** (most often a JWT, a JSON Web Token) carries the data itself: a small JSON payload such as the user id and role, plus a signature made with a secret only the server knows. Any instance can verify a token with just the key, with no storage lookup, which scales easily and suits several services. The cost is the mirror image: because nothing on the server records the token, you **cannot revoke it** before it expires, and everything in the payload is visible to anyone who holds the token (it is encoded, not encrypted).',
        'For the marketplace we use short-lived signed tokens, because phase 9 splits services that must all recognise a caller without calling one another. The price is paid in a short lifetime (15 minutes) and, later, a revocation list for the few cases that cannot wait. Neither answer is "better": cookie sessions are often the right choice for a single web app, and you should be able to defend either.',
      ],
    },
    {
      heading: 'What is inside a JWT',
      paragraphs: [
        'A JWT is three base64url strings joined by dots: `header.payload.signature`. The **header** says how it was signed, `{"alg":"HS256","typ":"JWT"}`. The **payload** holds the **claims**: `sub` (subject, our user id), `role`, `iat` (issued at) and `exp` (expiry), all as plain JSON. The **signature** is an HMAC-SHA256 of the first two parts using the secret key.',
        'Read that again, because it is the most misunderstood thing about tokens: the payload is **not secret**. Anyone can decode it with one line of code. The signature does not hide the data, it makes the data **tamper-evident**: if anyone changes a single character of the header or payload, the signature no longer matches and verification fails. So never put a password, a card number or any personal secret in a token. Put only what the server needs to authorise a request.',
        'HS256 is a symmetric scheme: the same secret signs and verifies, so every service that verifies could also forge. That is fine inside one trust boundary. When another party must verify tokens without being able to mint them (a third-party integration, a public API gateway), use an asymmetric algorithm such as RS256 or EdDSA, where only the private key signs and the public key verifies.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/identity/token.go',
          code: `type Claims struct {
	Sub  string \`json:"sub"\`
	Role string \`json:"role"\`
	Iat  int64  \`json:"iat"\`
	Exp  int64  \`json:"exp"\`
}

// header is constant: we only ever accept HS256, so an attacker cannot ask for alg "none".
var header = enc.EncodeToString([]byte(\`{"alg":"HS256","typ":"JWT"}\`))

func (s Signer) Issue(sub, role string) (string, error) {
	now := s.now()
	payload, _ := json.Marshal(Claims{Sub: sub, Role: role, Iat: now.Unix(), Exp: now.Add(s.TTL).Unix()})
	input := header + "." + enc.EncodeToString(payload)
	return input + "." + enc.EncodeToString(s.mac(input)), nil
}

func (s Signer) Verify(token string) (Claims, error) {
	parts := strings.Split(token, ".")
	if len(parts) != 3 || parts[0] != header {
		return Claims{}, ErrInvalidToken
	}
	sig, err := enc.DecodeString(parts[2])
	if err != nil || !hmac.Equal(sig, s.mac(parts[0]+"."+parts[1])) {
		return Claims{}, ErrInvalidToken
	}
	// ...decode the payload, then:
	if s.now().Unix() >= c.Exp {
		return Claims{}, ErrExpiredToken
	}
	return c, nil
}`,
        },
      ],
      walkthrough: {
        title: 'Verifying a token step by step',
        steps: [
          'Split the string on dots. Anything but exactly three parts is rejected before any cryptography runs.',
          'Compare the header to our constant `HS256` header. A token claiming `alg: none` or a different algorithm fails right here, because the server decides the algorithm and never reads it from the token.',
          'Recompute the HMAC over `header.payload` with our key and compare it to the signature using `hmac.Equal`, which is constant time. A mismatch means tampering or a different key.',
          'Only now decode the payload JSON, because until the signature is checked the contents are attacker-controlled text.',
          'Check `exp` against the clock. An expired token returns a different error so the client knows to log in again rather than treat it as an attack.',
        ],
      },
    },
    {
      heading: 'The classic JWT mistakes',
      paragraphs: [
        '**Trusting the header.** Early libraries let the token choose its own algorithm. An attacker would send `"alg":"none"` with no signature, and a naive verifier accepted it. Another variant switched RS256 to HS256 and signed with the server\'s public key. The defence is the line you saw: the verifier fixes the algorithm and ignores what the token claims.',
        '**No expiry, or a very long one.** A token without `exp` is a permanent password the user cannot rotate. Because tokens cannot be revoked, the lifetime is your only safety net. Fifteen minutes for an access token is typical. If a longer session is needed, pair it with a **refresh token**: long-lived, random, stored server-side (so it **can** be revoked), and used only to obtain new short access tokens.',
        '**Weak or leaked keys.** An HS256 secret shorter than the hash output can be brute-forced offline from a single captured token. The configuration code rejects secrets under 32 bytes and refuses to start in production without one. Load it from the environment, never commit it, and plan for rotation: accept a token signed with either the current or the previous key during the changeover.',
        '**Storing tokens where scripts can read them.** If a browser app keeps the token in `localStorage`, any cross-site scripting bug can steal it. An `HttpOnly` cookie cannot be read by scripts, at the cost of needing CSRF protection. That trade-off belongs to the front end, but your API should know which one it expects.',
      ],
      callout: {
        tone: 'warn',
        title: 'Do not roll your own crypto in production',
        body: 'Writing the signer by hand is the best way to understand it, and the tests below show how little code it takes. For production, use a maintained library such as golang-jwt/jwt, which has had the edge cases (key confusion, timing, claim validation) reviewed by many people. What you learn here is how to judge that library\'s configuration.',
      },
    },
  ],
  takeaways: [
    'Sessions keep data on the server and can be revoked instantly; signed tokens carry data and scale without lookups but cannot be revoked before expiry.',
    'A JWT is header.payload.signature; the payload is readable by anyone, so the signature gives tamper-evidence, not secrecy.',
    'The verifier fixes the algorithm and checks the signature in constant time before it trusts any claim, then checks exp.',
    'Use short access tokens (about 15 minutes) and, if you need long sessions, a revocable server-side refresh token.',
    'Keys must be at least 32 random bytes from the environment, and tokens should live in HttpOnly cookies or memory rather than localStorage.',
  ],
  recall: [
    {
      prompt: 'What is the main trade-off between sessions and JWTs?',
      answer: 'Sessions are looked up on the server so they can be revoked instantly but need shared storage. JWTs are self-contained and verify without lookup, but cannot be revoked before they expire.',
    },
    {
      prompt: 'Is the payload of a JWT encrypted?',
      answer: 'No. It is only base64url-encoded, so anyone can read it. The signature makes it tamper-evident, not secret, so never put secrets in it.',
    },
    {
      prompt: 'What defends against the alg none attack?',
      answer: 'The verifier hard-codes the accepted algorithm and compares the header to it, instead of trusting the algorithm named inside the token.',
    },
    {
      prompt: 'How do refresh tokens fix the no-revocation problem?',
      answer: 'The access token lives only minutes. A long-lived refresh token is stored on the server, so deleting it stops new access tokens from being issued.',
    },
  ],
  exercises: [
    {
      title: 'Support key rotation',
      prompt:
        'Change `Signer` so it can verify tokens signed with either the current key or a previous key, while always **issuing** with the current one. Add a `Previous []byte` field. Write tests that prove: a token issued before rotation still verifies, a new token verifies, and a token from an unknown third key is rejected.',
      hints: [
        'Move the MAC computation to a function that takes the key: `macWith(key, input)`.',
        'In `Verify`, try the current key first and then the previous one if it is set; accept if either matches.',
        'Compare with `hmac.Equal` for each key, and do not return early on the first mismatch if a previous key exists.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/identity/rotate_test.go',
          code: `package identity

import (
	"testing"
	"time"
)

func TestRotationAcceptsOldKeyButIssuesWithNew(t *testing.T) {
	oldKey := []byte("0123456789abcdef0123456789abcdef")
	newKey := []byte("fedcba9876543210fedcba9876543210")

	before := Signer{Key: oldKey, TTL: time.Minute}
	oldTok, _ := before.Issue("1", "buyer")

	after := Signer{Key: newKey, Previous: oldKey, TTL: time.Minute}
	if _, err := after.Verify(oldTok); err != nil {
		t.Fatalf("a token from the previous key should verify: %v", err)
	}
	newTok, _ := after.Issue("1", "buyer")
	if _, err := (Signer{Key: oldKey, TTL: time.Minute}).Verify(newTok); err == nil {
		t.Fatal("new tokens must be signed with the new key only")
	}
	third := Signer{Key: []byte("zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz"), TTL: time.Minute}
	foreign, _ := third.Issue("1", "admin")
	if _, err := after.Verify(foreign); err == nil {
		t.Fatal("a token from an unknown key must be rejected")
	}
}`,
        },
      ],
      explanation:
        'Rotation is a window, not a switch: for one token lifetime both keys verify, then you drop the old one. Because tokens last 15 minutes, the window can be short.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A token signer in your marketplace with Issue and Verify that passes tests for round trip, expiry with an injected clock, tampered payload, foreign key and alg none, plus a login endpoint that returns the token.',
    minutes: 75,
    steps: [
      'Write `Signer` with `Issue` and `Verify` using only `crypto/hmac`, `crypto/sha256`, `encoding/base64` and `encoding/json`, with a `Now` function field so tests control the clock.',
      'Write the five tests: round trip, expired, forged payload with the old signature, token from another key, and a header of alg none.',
      'Decode the payload of a real token with `base64 -d` in your terminal and confirm you can read the role, to prove it is not secret.',
      'Add `Previous` key support from the exercise and make the config reject a secret shorter than 32 bytes.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A user clicks "log out of all devices". With pure JWT access tokens and no server state, what is true?',
      [
        'Every token is invalid immediately because the server forgets',
        'Existing tokens stay valid until they expire on their own',
        'The signing key rotates automatically at the next request',
        'The tokens change contents once the user record updates',
      ],
      1,
      'A self-contained token needs no server record, so there is nothing to delete. Only expiry or a revocation list can end it early.',
    ),
    q(
      undefined,
      'Which fact about a JWT payload is correct?',
      [
        'It is encrypted with the signing key, so it is secret',
        'It is hashed, so it cannot be read back by anyone',
        'It is only encoded, so anyone holding it can read it',
        'It is compressed, so large payloads do not matter at all',
      ],
      2,
      'The payload is base64url JSON. The signature stops edits but does not hide the content.',
    ),
    q(
      'Spot the bug',
      'What vulnerability does this Verify have?',
      [
        'It compares the signature with == instead of in constant time',
        'It does not check exp before returning the claims at the end',
        'It lets the token pick the algorithm through its own header',
        'It decodes the payload before the signature is checked at all',
      ],
      2,
      'Reading alg from the token lets an attacker send none or switch algorithms. The verifier must fix the algorithm itself.',
      `func Verify(tok string) (Claims, error) {
	h, p, sig := split(tok)
	switch header(h).Alg {
	case "none":
		return decode(p), nil
	case "HS256":
		if !hmac.Equal(sig, mac(h+"."+p)) { return Claims{}, ErrInvalidToken }
	}
	return decode(p), nil
}`,
    ),
    q(
      undefined,
      'Which token lifetime strategy fits the lesson for a marketplace with several services?',
      [
        'Tokens that never expire so users are never logged out',
        'A thirty day access token stored in localStorage always',
        'Short access tokens plus a revocable server-side refresh token',
        'A new random token per request stored in every service',
      ],
      2,
      'Short lifetimes limit the damage of theft, and a stored refresh token gives you the revocation that JWTs lack.',
    ),
    q(
      undefined,
      'A token\'s signature is valid but exp is in the past. What should Verify return?',
      [
        'An expired-token error, so the client can log in again',
        'A success, because the signature proves it was genuine',
        'A panic, since expiry in the past is a programming bug',
        'An invalid-token error identical to a tampered signature',
      ],
      0,
      'A distinct expired error lets the client refresh or re-login instead of treating the request as an attack.',
    ),
    q(
      undefined,
      'When should you choose an asymmetric algorithm such as RS256 over HS256?',
      [
        'When tokens must be smaller than three hundred bytes total',
        'When a party must verify tokens but must not be able to mint them',
        'When the server has no access to a source of true randomness',
        'When the signing secret is shorter than thirty-two bytes now',
      ],
      1,
      'With HS256 anyone who can verify can also forge. With a key pair, the public key verifies and only the private key signs.',
    ),
  ],
};
