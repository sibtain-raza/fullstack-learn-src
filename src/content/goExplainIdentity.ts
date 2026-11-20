import type { GoExplanation } from './goExplain';

/** Phase 1: Identity. Plain English, for readers who know basic coding but little Go. */
export const identityExplanations: GoExplanation[] = [
  {
    key: '1ju16qu',
    starts: 'func HashWith(password string, p Params) (string, error) {',
    points: [
      {
        snippet: `salt := make([]byte, 16)
if _, err := rand.Read(salt); err != nil {`,
        why: `A salt is random data mixed into every password, so two users with the same password get different hashes. make builds a list of 16 empty bytes and rand.Read fills it with secure random values. The if statement runs the call and checks the error in one line, and the underscore ignores the count of bytes we do not need.`,
        guide: 'errors',
      },
      {
        snippet: `key := argon2.IDKey([]byte(password), salt, p.Time, p.MemoryKiB, p.Threads, p.KeyLen)`,
        why: `Argon2id is a password hash that is slow and uses a lot of memory on purpose, so guessing millions of passwords is expensive for an attacker. []byte(password) converts the text to bytes, which is what the function needs. The cost settings come from Params, so they can be raised later.`,
        guide: 'strings',
      },
      {
        snippet: `return fmt.Sprintf("$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s", ...)`,
        why: `We store the settings together with the hash in one text value. Later we can read the settings back and know how this hash was made, even after we change our defaults. Sprintf builds a string from a pattern, with %d for numbers and %s for text.`,
        guide: 'strings',
      },
      {
        snippet: `func Verify(password, encoded string) (bool, error) {`,
        why: `Two values come back: a yes or no answer, and an error. The error is for a broken stored value. A wrong password is not an error, it is simply false.`,
        guide: 'functions',
      },
      {
        snippet: `return subtle.ConstantTimeCompare(got, want) == 1, nil`,
        why: `A normal comparison stops at the first different byte, and the tiny time difference can leak information. ConstantTimeCompare always takes the same time, so timing reveals nothing. It returns 1 for equal, which is why the code compares the result with 1.`,
        guide: 'strings',
      },
    ],
  },
  {
    key: '1cedwka',
    starts: 'package identity',
    points: [
      {
        snippet: `parts := strings.Split(encoded, "$")
if len(parts) != 6 || parts[1] != "argon2id" {
	return Params{}, ErrBadHash
}`,
        why: `Split cuts the stored text at every dollar sign into a list. Before trusting the list we check it has exactly six parts and the right algorithm name. Never read stored data without checking its shape first.`,
        guide: 'slices-maps',
      },
      {
        snippet: `fmt.Sscanf(parts[3], "m=%d,t=%d,p=%d", &p.MemoryKiB, &p.Time, &p.Threads)`,
        why: `Sscanf reads numbers out of text using a pattern, the reverse of Sprintf. The & sign passes the address of each field, so the function can write the numbers directly into p. Without the pointers it could only change copies.`,
        guide: 'pointers',
      },
      {
        snippet: `func NeedsRehash(encoded string, want Params) bool {`,
        why: `After a user logs in successfully, we know their real password. This function says whether the stored hash is weaker than today's settings. If it is, we quietly store a new, stronger hash, so security improves without asking anyone to reset a password.`,
        guide: 'functions',
      },
      {
        snippet: `if err != nil {
	return true
}`,
        why: `If we cannot even read the old hash, the safe answer is "replace it". Failing toward the safer outcome is a good habit for security code.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: '5iya82',
    starts: 'package identity',
    points: [
      {
        snippet: `weak, _ := HashWith("pw", Params{Time: 1, MemoryKiB: 8, Threads: 1, KeyLen: 32})`,
        why: `The test makes a deliberately weak hash with tiny settings. The underscore ignores the error, which is acceptable in a test where the call cannot fail. Params{Time: 1, ...} names each field, so the code stays correct even if a field is added later.`,
        guide: 'structs',
      },
      {
        snippet: `if !NeedsRehash(weak, strong) {
	t.Fatal("a weaker hash should be flagged")
}`,
        why: `A test needs both sides. First it proves a weak hash is flagged. Fatal stops the test at once with a clear message if the function says false.`,
        guide: 'testing',
      },
      {
        snippet: `if NeedsRehash(same, strong) {
	t.Fatal("a hash made with today's settings should not be flagged")
}`,
        why: `The second check protects against the opposite bug: a function that always says "rehash" would rewrite every hash on every login. This test catches that.`,
        guide: 'testing',
      },
    ],
  },
  {
    key: 'nl6mo5',
    starts: 'type Claims struct {',
    points: [
      {
        snippet: `Sub  string \`json:"sub"\``,
        why: `The text in backticks is a struct tag. It tells the JSON package to use the name "sub" in the token. Field names must start with a capital letter, or JSON ignores them, so the tag gives the short lower-case name the JWT standard expects.`,
        guide: 'json',
      },
      {
        snippet: `var header = enc.EncodeToString([]byte(\`{"alg":"HS256","typ":"JWT"}\`))`,
        why: `The header is the same every time, because we only ever accept one algorithm. A known attack asks the server to accept "alg": "none", meaning no signature. Since we compare against this fixed header, that attack cannot work.`,
        guide: 'strings',
      },
      {
        snippet: `func (s Signer) Issue(sub, role string) (string, error) {
	now := s.now()`,
        why: `s.now() is a function stored in the Signer instead of calling time.Now directly. In production it returns the real time, and in tests it can return a fixed time, so expiry can be tested without waiting.`,
        guide: 'time',
      },
      {
        snippet: `return input + "." + enc.EncodeToString(s.mac(input)), nil`,
        why: `A token is three parts joined by dots: the header, the payload and a signature (a MAC) made from them with a secret key. Anyone can read the payload, but nobody can change it without the key.`,
        guide: 'strings',
      },
      {
        snippet: `if err != nil || !hmac.Equal(sig, s.mac(parts[0]+"."+parts[1])) {
	return Claims{}, ErrInvalidToken
}`,
        why: `We work out the signature ourselves and compare it with the one in the token. hmac.Equal compares in constant time, so timing leaks nothing. Both a bad signature and bad text return the same error, so an attacker learns nothing about which part was wrong.`,
        guide: 'errors',
      },
      {
        snippet: `if s.now().Unix() >= c.Exp {
	return Claims{}, ErrExpiredToken
}`,
        why: `A valid signature is not enough. The token also has an expiry time, and a stolen token should stop working soon. Expired tokens return a separate error, so the client knows to log in again.`,
        guide: 'time',
      },
    ],
  },
  {
    key: 'ux4m80',
    starts: 'package identity',
    points: [
      {
        snippet: `after := Signer{Key: newKey, Previous: oldKey, TTL: time.Minute}`,
        why: `To change a secret key without logging everyone out, the signer keeps the previous key too. It signs with the new key but still accepts tokens signed with the old one until they expire.`,
        guide: 'structs',
      },
      {
        snippet: `if _, err := (Signer{Key: oldKey, TTL: time.Minute}).Verify(newTok); err == nil {`,
        why: `The parentheses around Signer{...} are required. Go cannot tell whether the curly brace starts a block or a struct value inside an if line, so we wrap the struct in brackets. This line proves that new tokens work only with the new key.`,
        guide: 'structs',
      },
      {
        snippet: `third := Signer{Key: []byte("zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz"), TTL: time.Minute}`,
        why: `A third, unknown key stands in for an attacker. A token signed with any key we do not know must be refused, even if its contents say "admin".`,
        guide: 'testing',
      },
      {
        snippet: `t.Fatalf("a token from the previous key should verify: %v", err)`,
        why: `%v prints the error value in the message. When a test fails, the message should say what was expected and what was seen, so you do not have to add debugging code to find out.`,
        guide: 'testing',
      },
    ],
  },
  {
    key: 'u1x17',
    starts: 'func Authenticate(signer identity.Signer) func(http.Handler) http.Handler {',
    points: [
      {
        snippet: `func Authenticate(signer identity.Signer) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {`,
        why: `Three functions nested: Authenticate takes the signer and returns a middleware; the middleware takes the next handler and returns a new handler. Each inner function keeps access to the outer variables, which is a closure. This is the standard shape of Go middleware.`,
        guide: 'closures',
      },
      {
        snippet: `token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")`,
        why: `CutPrefix removes "Bearer " from the start of the header and tells us, with ok, whether it was there at all. A request without the prefix is rejected straight away.`,
        guide: 'strings',
      },
      {
        snippet: `WriteError(w, http.StatusUnauthorized, "missing bearer token")
return`,
        why: `After writing an error response we must return. If we forgot, the code would carry on and also call the real handler, which is a serious bug. 401 means "I do not know who you are".`,
        guide: 'http',
      },
      {
        snippet: `claims, err := signer.Verify(token)`,
        why: `Verify checks the signature and the expiry. The message for a bad token is the same whether it was forged or expired, so an attacker cannot learn which one it was.`,
        guide: 'errors',
      },
      {
        snippet: `context.WithValue(r.Context(), claimsKey{}, claims)`,
        why: `We attach the verified user to the request context, so later handlers can read who is calling without checking the token again. claimsKey{} is a private empty type used as the key, so no other package can accidentally use the same key and overwrite it.`,
        guide: 'context',
      },
    ],
  },
  {
    key: 'efraif',
    starts: 'package products',
    points: [
      {
        snippet: `type store struct {
	mu    sync.Mutex
	items map[string]struct{ owner string; cents int64 }
}`,
        why: `A map is not safe to use from several requests at once, so a mutex guards it. The map value is an anonymous struct, a small struct defined right where it is used. It keeps the example short.`,
        guide: 'sync',
      },
      {
        snippet: `s.mu.Lock()
defer s.mu.Unlock()`,
        why: `Lock waits until nobody else holds the lock. The defer on the next line makes sure Unlock runs when the function ends, on every path. Writing them together stops you forgetting to unlock.`,
        guide: 'defer',
      },
      {
        snippet: `if !ok || it.owner != owner {
	return false // same answer for "missing" and "not yours"
}`,
        why: `A product that does not exist and a product that belongs to someone else get the same answer. If they differed, an attacker could discover which product ids exist by trying them. The rule is: the update matches only when both the id and the owner match.`,
        guide: 'errors',
      },
      {
        snippet: `if r.Header.Get("X-Role") != "seller" {
	http.Error(w, "forbidden", http.StatusForbidden)
	return
}`,
        why: `Role checking: a buyer is known but not allowed, which is 403 Forbidden. This is different from 401, where we do not know the caller. In the real app these values come from the verified token, never from headers the client can type.`,
        guide: 'http',
      },
      {
        snippet: `call := func(user, role string) int {`,
        why: `A small function defined inside the test, to avoid repeating six lines of setup for each case. It builds a fake request, runs the handler and returns the status code.`,
        guide: 'closures',
      },
      {
        snippet: `if got := call("seller-B", "seller"); got != http.StatusNotFound {`,
        why: `The key test: a different seller, with the right role, still cannot change this product. The if line runs the call and checks the result in one statement. The answer is 404, not 403, so it does not even reveal that the product exists.`,
        guide: 'testing',
      },
    ],
  },
  {
    key: '1y37v8x',
    starts: 'func (o *OIDC) Start(w http.ResponseWriter, r *http.Request) {',
    points: [
      {
        snippet: `b := make([]byte, 16)
_, _ = rand.Read(b)
state := hex.EncodeToString(b)`,
        why: `The state is a random value we make before sending the user away to sign in. When they come back it must match, which proves the return trip started from our own site and not from an attacker. Random bytes are turned into readable hex text.`,
        guide: 'slices-maps',
      },
      {
        snippet: `verifier := oauth2.GenerateVerifier()`,
        why: `PKCE adds a second secret that only this browser knows. The provider gets a hash of it first and the secret itself only at the end, so a stolen authorization code is useless without it.`,
        guide: 'strings',
      },
      {
        snippet: `http.SetCookie(w, o.cookie(stateCookie, state, 10*time.Minute))`,
        why: `We keep the state and verifier in short-lived cookies, so the server does not have to remember anything between the two requests. 10*time.Minute is a Duration: always write the unit.`,
        guide: 'time',
      },
      {
        snippet: `http.Redirect(w, r, o.Config.AuthCodeURL(state, oauth2.S256ChallengeOption(verifier)), http.StatusFound)`,
        why: `We send the browser to the provider's sign-in page. The URL carries the state and the hashed challenge. StatusFound is the normal 302 redirect.`,
        guide: 'http',
      },
      {
        snippet: `if err != nil || sc.Value == "" || sc.Value != r.URL.Query().Get("state") {
	return "", ErrOIDC // the request did not start here
}`,
        why: `On the way back we compare the state in the cookie with the state in the URL. If either is missing or they differ, we stop. Every failure returns the same ErrOIDC, so the page does not reveal which check failed.`,
        guide: 'errors',
      },
      {
        snippet: `tok, err := o.Config.Exchange(r.Context(), r.URL.Query().Get("code"), oauth2.VerifierOption(vc.Value))`,
        why: `We swap the one-time code for a token, sending the verifier as proof. r.Context() is passed so that if the user closes the page, the call to the provider stops too.`,
        guide: 'context',
      },
    ],
  },
  {
    key: 'tlwx8s',
    starts: 'func s256(verifier string) string {',
    points: [
      {
        snippet: `sum := sha256.Sum256([]byte(verifier))
return base64.RawURLEncoding.EncodeToString(sum[:])`,
        why: `Sum256 returns a fixed-size array of 32 bytes. sum[:] turns the array into a slice, which is what the encoder wants. RawURLEncoding is the URL-safe base64 form without padding that the PKCE standard requires.`,
        guide: 'slices-maps',
      },
      {
        snippet: `provider, setChallenge := fakeProviderPKCE(t, true)`,
        why: `A fake sign-in provider that runs inside the test, so no real Google account is needed. It returns the fake and a function the test uses to tell it which challenge it should expect.`,
        guide: 'testing',
      },
      {
        snippet: `loc, _ := url.Parse(rec.Header().Get("Location"))
setChallenge(loc.Query().Get("code_challenge"))`,
        why: `The test reads the redirect address our code produced and takes the challenge out of it, the way a real provider would. The underscore ignores a parse error that cannot happen here.`,
        guide: 'http',
      },
      {
        snippet: `for i, c := range cookies {
	if c.Name == verifierCookie {
		cookies[i] = &http.Cookie{Name: verifierCookie, Value: "a-different-verifier-value-0123456789abcdef"}`,
        why: `We simulate an attacker swapping the verifier. In a range loop, c is only a copy, so changing c would do nothing. We assign to cookies[i] to change the real list. This is a common Go trap.`,
        guide: 'slices-maps',
      },
      {
        snippet: `if _, err := callback(o, cookies, state, "good-code"); err == nil {
	t.Fatal("a verifier that does not match the challenge must be refused")
}`,
        why: `The test passes only when an error appears. A matching verifier worked a few lines earlier, so this proves the verifier is really what protects the login.`,
        guide: 'testing',
      },
    ],
  },
];
