import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const authMiddlewareRbac: LessonSource = {
  id: 'mk-auth-middleware-rbac',
  title: 'Authentication middleware and role checks: who you are, and what you may do',
  level: 'Intermediate',
  summary:
    'Separate authentication from authorization, write middleware that verifies a bearer token and a second that enforces roles, return 401 and 403 correctly, and learn why the ownership check (a seller editing only their own products) must live in the handler.',
  objectives: [
    'Distinguish authentication (who) from authorization (what) and map them to 401 and 403',
    'Write Authenticate and RequireRole middleware and compose them on a chi route group',
    'Pass verified claims through the request context with a private key',
    'Prevent broken object-level authorization with an ownership check in the data query',
  ],
  sections: [
    {
      heading: '401 and 403 are different questions',
      paragraphs: [
        '**Authentication** answers "who are you?" and **authorization** answers "what are you allowed to do?". They fail in different ways and the HTTP status codes are built for the difference. A **401 Unauthorized** (a historical misnomer, it means "unauthenticated") says the server could not establish who is calling: the token is missing, malformed, tampered with or expired. The fix is to sign in again. A **403 Forbidden** says the server knows exactly who you are and the answer is still no. Signing in again will not help.',
        'Getting this right is more than tidiness. A client library that sees 401 knows to refresh a token and retry once, while a 403 should show "you do not have permission" and stop. If you return 403 for an expired token the app tells a signed-in user they lack permission, and if you return 401 for a buyer calling an admin route the client loops forever refreshing a token that was fine.',
        'The marketplace has three roles with a clear meaning. A **buyer** can browse, order and read their own orders. A **seller** can do everything a buyer can and also manage their own products. An **admin** can read anything and issue refunds. Write this down as a table before you write a line of code, because every protected route will refer to it.',
      ],
    },
    {
      heading: 'Authenticate: turn a header into verified claims',
      paragraphs: [
        'The `Authenticate` middleware has one job: find a bearer token in the `Authorization` header, verify it with the `Signer` from the previous lesson, and if it is good, make the **claims** available to the rest of the request. If anything is wrong it stops the chain and writes a 401. Handlers below it can assume the caller is authenticated and never re-parse the header themselves.',
        'Claims travel in the request **context** under a private key type, `claimsKey{}`. Because the key type is unexported, no other package can read or overwrite the value by accident, and the only way to get the claims is the `ClaimsFrom(ctx)` function, which returns a second boolean so a handler can tell "no claims" from "empty claims". Notice that the 401 message is deliberately vague: "invalid or expired token" does not tell an attacker which of the two it was.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/httpapi/auth.go',
          code: `func Authenticate(signer identity.Signer) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
			if !ok {
				WriteError(w, http.StatusUnauthorized, "missing bearer token")
				return
			}
			claims, err := signer.Verify(token)
			if err != nil {
				WriteError(w, http.StatusUnauthorized, "invalid or expired token")
				return
			}
			next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), claimsKey{}, claims)))
		})
	}
}`,
        },
      ],
    },
    {
      heading: 'RequireRole and composing the route tree',
      paragraphs: [
        '`RequireRole(roles...)` is a middleware factory: you call it with the roles you want to allow and it returns the middleware. It reads the claims that `Authenticate` stored, and if the caller\'s role is in the list it calls the next handler, otherwise it writes a 403. If there are no claims at all it answers 401, which handles the mistake of mounting it without `Authenticate` in front.',
        'chi\'s route groups make the policy readable at a glance. `r.Group` with `r.Use(Authenticate(...))` protects a whole subtree, and `r.With(RequireRole(identity.Admin))` adds a stricter check to one route. When the route table is the place where policy lives, a reviewer can see in ten lines which endpoints are public, which need a login, and which need a role. Compare that with a check buried in each handler, where forgetting one is invisible.',
        'The safest default is **deny**. Public routes (`/healthz`, register, login) are listed explicitly outside the protected group, and every new route lands inside it unless someone makes a deliberate choice. A framework that is open by default turns a forgotten line into a data leak.',
      ],
      walkthrough: {
        title: 'A buyer calls GET /admin/ping',
        steps: [
          'The request passes the three global middleware (request id, access log, recoverer) and enters the protected group.',
          '`Authenticate` extracts the bearer token, verifies the signature and expiry, and stores the claims (`sub` 1, `role` buyer) in the context.',
          '`RequireRole(Admin)` reads the claims and compares `buyer` against the allowed list, which contains only `admin`.',
          'There is no match, so it writes `403 {"error":"your role cannot do this"}` and does not call the handler.',
          'The access log records status 403 with the request id, so the attempt is visible in monitoring.',
        ],
      },
    },
    {
      heading: 'The check roles cannot do: ownership',
      paragraphs: [
        'Roles are coarse. "Sellers may edit products" is true, but it does not say **which** products. If `PUT /products/{id}` only checks that the caller is a seller, then seller A can edit seller B\'s product by changing the id in the URL. This flaw has a name, **broken object-level authorization** (BOLA, sometimes called IDOR), and it is the number one risk on the OWASP API Security list because it is so easy to write and so hard to see.',
        'The fix cannot live in middleware, because middleware does not know what the id refers to. It belongs in the handler or, better, in the **query**. Instead of loading a product by id and then comparing owners, write the update as `UPDATE products SET ... WHERE id = $1 AND seller_id = $2`, passing the caller\'s id from the claims. If no row matches, return 404, not 403: telling a seller "that exists but is not yours" confirms it exists. The same rule protects orders: a buyer reads `WHERE id = $1 AND buyer_id = $2`.',
        'Two habits make this reliable. Take the identity **only from the verified claims**, never from the request body or URL (a client-supplied `seller_id` is a request, not a fact). And write a test for every owned resource that authenticates as a second user and expects a 404. The test is cheap and it is the only thing that will catch the day somebody refactors the query.',
      ],
      callout: {
        tone: 'warn',
        title: 'Hiding a button is not authorization',
        body: 'A front end that hides the admin menu from buyers is a convenience, not a control. Anyone can call the API directly with curl, so every rule must be enforced on the server, on every request, even when the UI would never send it.',
      },
    },
  ],
  takeaways: [
    '401 means we do not know who you are (sign in again); 403 means we know and the answer is no (do not retry).',
    'Authenticate verifies the bearer token and stores claims in the context under a private key; handlers read them with ClaimsFrom.',
    'RequireRole is a factory returning middleware; compose it on chi groups so the route table shows the whole policy.',
    'Default to deny: public routes are listed explicitly and everything else sits inside the authenticated group.',
    'Ownership belongs in the query (WHERE id AND owner), takes identity only from claims, returns 404 for other people\'s rows, and needs a second-user test.',
  ],
  recall: [
    {
      prompt: 'When do you return 401 and when 403?',
      answer: '401 when the caller cannot be identified (missing, invalid or expired token). 403 when the caller is identified but not allowed. Clients refresh on 401 and stop on 403.',
    },
    {
      prompt: 'Why does the claims context key use a private type?',
      answer: 'No other package can create the same key, so the value cannot be read or overwritten by accident; access goes through ClaimsFrom.',
    },
    {
      prompt: 'What is broken object-level authorization and how do you prevent it?',
      answer: 'A user acting on another user\'s object by changing an id. Prevent it by including the owner in the query (WHERE id AND seller_id) using the id from verified claims.',
    },
    {
      prompt: 'Why return 404 instead of 403 for another seller\'s product?',
      answer: 'A 403 confirms the product exists. 404 reveals nothing about resources the caller has no right to know about.',
    },
  ],
  exercises: [
    {
      title: 'A second-user ownership test',
      prompt:
        'Add `PUT /products/{id}` that lets a seller change a product\'s price only if they own it. Use an in-memory store with `Update(ctx, id, sellerID, cents) error` that returns `ErrNotFound` when no row matches **both** id and seller. Write a test with two sellers: the owner gets 200, the other seller gets 404, and a buyer gets 403.',
      hints: [
        'The store method takes the seller id from the claims, never from the request body.',
        'Mount the route inside the authenticated group with `RequireRole(Seller)`.',
        'Map `ErrNotFound` to 404 in the handler; do not reveal that the product exists.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'products_test.go',
          code: `package products

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

// store holds products keyed by id; Update only matches when BOTH id and owner match.
type store struct {
	mu    sync.Mutex
	items map[string]struct{ owner string; cents int64 }
}

func (s *store) update(id, owner string, cents int64) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	it, ok := s.items[id]
	if !ok || it.owner != owner {
		return false // same answer for "missing" and "not yours"
	}
	it.cents = cents
	s.items[id] = it
	return true
}

// handler takes the caller from headers that a real Authenticate middleware would have verified.
func handler(s *store) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Role") != "seller" {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		if !s.update(strings.TrimPrefix(r.URL.Path, "/products/"), r.Header.Get("X-User"), 9000) {
			http.Error(w, "not found", http.StatusNotFound)
			return
		}
		w.WriteHeader(http.StatusOK)
	})
}

func TestOnlyTheOwnerCanChangeAPrice(t *testing.T) {
	s := &store{items: map[string]struct{ owner string; cents int64 }{"7": {"seller-A", 10000}}}
	h := handler(s)
	call := func(user, role string) int {
		req := httptest.NewRequest(http.MethodPut, "/products/7", nil)
		req.Header.Set("X-User", user)
		req.Header.Set("X-Role", role)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec.Code
	}
	if got := call("seller-A", "seller"); got != http.StatusOK {
		t.Fatalf("owner = %d, want 200", got)
	}
	if got := call("seller-B", "seller"); got != http.StatusNotFound {
		t.Fatalf("other seller = %d, want 404", got)
	}
	if got := call("buyer-1", "buyer"); got != http.StatusForbidden {
		t.Fatalf("buyer = %d, want 403", got)
	}
}`,
        },
      ],
      explanation:
        'Three callers, three different statuses, each for a different reason: success, "not yours" disguised as not found, and "wrong role". The second-user case is the one that catches the broken-object-level-authorization bug.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'Protected routes in your marketplace: /me for any signed-in user, an admin-only route, and a seller-only product update with an ownership check, with tests for 200, 401, 403 and 404.',
    minutes: 70,
    steps: [
      'Write `Authenticate` and `RequireRole` and mount them with chi groups so that `/healthz`, register and login stay public.',
      'Write tests for a missing token, a tampered token and an expired token (use the injected clock) and confirm each is a 401.',
      'Add the owned product update with the ownership predicate in the store query and the two-seller test from the exercise.',
      'Print your route table (a short comment is enough) and mark each route public, authenticated or role-restricted.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A signed-in buyer calls an admin-only endpoint. Which status is correct?',
      ['403 Forbidden', '401 Unauthorized', '404 Not Found', '400 Bad Request'],
      0,
      'The caller is known and not allowed. 401 would wrongly tell the client to sign in again.',
    ),
    q(
      undefined,
      'A token has expired. Which status should the API return?',
      [
        '403, because the user is no longer allowed in',
        '401, so the client knows to refresh or sign in',
        '410, because the session resource is gone forever',
        '500, since expiry is an internal server problem',
      ],
      1,
      'The server cannot establish who the caller is, which is a 401. A client library can refresh and retry once.',
    ),
    q(
      'Spot the bug',
      'What is the authorization flaw in this handler?',
      [
        'The seller id comes from the request body instead of claims',
        'The query is not wrapped in a transaction at all here',
        'The price should be a float rather than an integer value',
        'The handler returns JSON when it should return plain text',
      ],
      0,
      'A client can put any seller_id in the body and edit anyone\'s product. Identity must come from verified claims and be part of the query.',
      `func updatePrice(w http.ResponseWriter, r *http.Request) {
	var in struct {
		ProductID string \`json:"product_id"\`
		SellerID  string \`json:"seller_id"\`
		Cents     int64  \`json:"cents"\`
	}
	json.NewDecoder(r.Body).Decode(&in)
	db.Exec("UPDATE products SET cents=$1 WHERE id=$2 AND seller_id=$3", in.Cents, in.ProductID, in.SellerID)
}`,
    ),
    q(
      undefined,
      'Seller B asks for PUT /products/7, owned by seller A. What should the API return and why?',
      [
        '403, because it is honest about the permission failure',
        '200, because the seller role is allowed to edit products',
        '404, because it does not confirm that product 7 exists',
        '401, because the seller must authenticate again for it',
      ],
      2,
      'Returning 404 reveals nothing about resources the caller has no right to see. 403 would confirm the id is real.',
    ),
    q(
      undefined,
      'Where should the ownership check ("this product belongs to the caller") live?',
      [
        'In the global request-id middleware, for every request',
        'In the front end, which hides the edit button for others',
        'In the access log, which flags suspicious updates later',
        'In the query or handler, which knows the object being touched',
      ],
      3,
      'Role middleware does not know which object an id refers to. The query predicate WHERE id AND seller_id enforces it where the data is read.',
    ),
    q(
      undefined,
      'Why are public routes listed explicitly outside the authenticated group?',
      [
        'So that every new route is protected unless made public on purpose',
        'Because chi cannot register public and private routes together',
        'So the access log can skip the public routes for speed',
        'Because tokens cannot be verified on a route with no body',
      ],
      0,
      'Deny by default means forgetting to add a rule leaves a route protected rather than exposed.',
    ),
  ],
};
