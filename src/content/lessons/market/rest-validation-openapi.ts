import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const restValidationOpenapi: LessonSource = {
  id: 'mk-rest-validation-openapi',
  title: 'A REST API for products: status codes, validation errors and an OpenAPI contract that is tested',
  level: 'Intermediate',
  summary:
    'Design the product endpoints so clients can predict them: resource-oriented URLs, the right status codes, a consistent error body that lists every bad field, strict JSON decoding, and an OpenAPI file that a test keeps in step with the router.',
  objectives: [
    'Design URLs, methods and status codes for a resource, including 201 with Location, 204 and 422',
    'Decode request bodies strictly with size limits and return field-level validation errors',
    'Keep server-controlled fields (id, seller, timestamps) out of client input',
    'Write an OpenAPI 3 spec and a test that fails when the spec and the routes disagree',
  ],
  sections: [
    {
      heading: 'Resources, verbs and the codes they earn',
      paragraphs: [
        'A REST API models **things** (nouns) and uses HTTP\'s verbs to act on them. The product endpoints are `GET /products` (the collection), `POST /products` (create one), `GET /products/{id}`, `PUT /products/{id}` (replace) and `DELETE /products/{id}`. The URL names the resource, the method says what to do, and you avoid verbs in paths (`/createProduct`) because the verb is already in the method. Clients that learn one resource can guess the others, which is most of the value of the style.',
        'Status codes carry the result so clients do not have to parse messages. A successful create returns **201 Created** with a `Location` header pointing at the new resource. A successful read or update is **200**. A delete that has nothing to say is **204 No Content**. A malformed request (bad JSON, bad query parameter) is **400**. A well-formed request whose content breaks a rule (a negative price) is **422 Unprocessable Content**, which separates "I could not read this" from "I read it and it is not acceptable". Missing is **404**, not signed in is **401**, not allowed is **403**, and a clash such as a duplicate email is **409**.',
        'Two properties are worth understanding by name. `GET`, `PUT` and `DELETE` are **idempotent**: doing them twice leaves the same state as doing them once, so a client can safely retry after a timeout. `POST /products` is not idempotent: retrying a create makes a second product. That asymmetry becomes a serious problem for orders and payments, and phase 4 solves it with idempotency keys. For now notice that choosing `PUT` for a replace is a promise about safe retries.',
      ],
    },
    {
      heading: 'Decoding input strictly',
      paragraphs: [
        'Input is where most bugs and attacks enter, so be strict at the edge. The shared `decode` helper does three things before your code sees a byte. `http.MaxBytesReader` caps the body at one megabyte, so a client cannot make the server buffer a gigabyte. `DisallowUnknownFields` makes the decoder fail on a field the struct does not have, so a typo like `"stok": 5` is an error instead of a silently ignored value, and a client cannot smuggle in fields you did not intend to accept. And a decode failure returns 400 with a plain message and never echoes the parser error back.',
        'The input type is **separate from the stored type**. `catalog.Input` has only the fields a seller may set: name, description, price, stock. `Product` also has `id`, `seller_id` and `created_at`. If you decoded straight into `Product`, a client could send `"seller_id": "someone-else"` and your handler would trust it. This is **mass assignment**, a bug that has leaked admin flags and ownership in many real systems. Decoding into a narrow input struct, and setting the server-controlled fields in code from the token, removes the whole class.',
        '`Validate()` returns a `map[string]string`, one message per bad field, rather than the first error. A form that reports one problem at a time makes people submit five times; reporting all of them at once lets a client fix everything in one pass. The 422 body is `{"error": "invalid product", "fields": {"name": "...", "price_cents": "..."}}`: a stable, machine-readable shape, with a human message for each field. Validation here is for good messages; the database CHECK constraints from the earlier lesson remain the real guard.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/catalog/catalog.go',
          code: `// Input is what a seller may set. Everything else (id, seller, timestamps) is decided by the server.
type Input struct {
	Name        string \`json:"name"\`
	Description string \`json:"description"\`
	PriceCents  int64  \`json:"price_cents"\`
	Stock       int    \`json:"stock"\`
}

func (in Input) Validate() map[string]string {
	problems := map[string]string{}
	if n := len([]rune(in.Name)); n < 1 || n > 120 {
		problems["name"] = "must be 1 to 120 characters"
	}
	if in.PriceCents <= 0 {
		problems["price_cents"] = "must be greater than 0"
	}
	if in.Stock < 0 {
		problems["stock"] = "must not be negative"
	}
	return problems
}`,
        },
      ],
      walkthrough: {
        title: 'POST /products with three bad fields',
        steps: [
          'The router matches `POST /products`, and `Authenticate` and `RequireRole(Seller)` run first, so an anonymous caller gets 401 and a buyer gets 403 before any parsing.',
          '`decode` wraps the body in a one megabyte limit and decodes strictly into `catalog.Input`. Unknown fields or broken JSON stop here with a 400.',
          '`Validate` runs and finds an empty name, a zero price and negative stock, so it returns three entries.',
          'The handler writes status 422 and `{"error":"invalid product","fields":{...}}` listing all three, and no database call is made.',
          'With valid input the handler calls `Create` with the seller id from the **token claims**, then returns 201 with a `Location: /products/{id}` header and the stored product.',
        ],
      },
    },
    {
      heading: 'A contract that cannot drift',
      paragraphs: [
        'An **OpenAPI** file is a machine-readable description of your API: paths, methods, parameters, request and response shapes, security. Front-end and mobile developers generate clients and mock servers from it, API gateways validate against it, and documentation tools render it. Its danger is the same as any documentation: it goes stale the day someone adds a route and forgets to update it.',
        'The marketplace removes that risk with a **contract test**. The spec is embedded into the binary and served at `/openapi.yaml`. A test parses the spec to a set of `METHOD path` pairs, uses `chi.Walk` to list every route the router really serves, and fails in both directions: a route that is not documented, and a documented route nobody built. Now the spec cannot silently rot, because adding an endpoint without describing it turns the build red.',
        'Keep the spec honest about errors too. List every status a route can return (`401`, `403`, `404`, `422`) because clients write code against what you promise. And treat a change to the spec as a change to a public interface: adding an optional field is safe, but removing a field, tightening a validation rule or changing a status code can break clients you cannot see. That is the topic of API evolution later in the course; the contract test is what makes the change visible in review.',
      ],
      callout: {
        tone: 'tip',
        title: 'Spec first or code first?',
        body: 'Teams that write the OpenAPI file first and generate server stubs get strong guarantees but need a generator in the build. Writing the code first and testing that the spec matches, as here, is lighter and works well for one team. Either way, the rule is that a machine checks the match.',
      },
    },
  ],
  takeaways: [
    'Name resources with nouns and let the method carry the verb; use 201 with Location, 204, 400, 401, 403, 404, 409 and 422 for what they mean.',
    'GET, PUT and DELETE are idempotent and safe to retry; POST create is not, which motivates idempotency keys later.',
    'Decode strictly: cap the body, reject unknown fields, and decode into a narrow input type so clients cannot set server-controlled fields.',
    'Return every validation problem at once in a stable field-keyed body, and keep database constraints as the real guard.',
    'Embed the OpenAPI spec, serve it, and test it against the router in both directions so it cannot drift.',
  ],
  recall: [
    {
      prompt: 'What is the difference between 400 and 422?',
      answer: '400 means the request could not be read (bad JSON, bad parameter). 422 means it was read fine but its content breaks a rule, such as a negative price.',
    },
    {
      prompt: 'What is mass assignment and how does the lesson avoid it?',
      answer: 'A client sets fields it should not (seller_id, an admin flag) because the handler decodes straight into the stored type. A narrow Input type plus server-set fields from the token prevents it.',
    },
    {
      prompt: 'Why is PUT safe to retry but POST create is not?',
      answer: 'PUT replaces a resource with the same state however often it runs, so it is idempotent. POST create adds a new resource each time unless you add an idempotency key.',
    },
    {
      prompt: 'How does the contract test stop the OpenAPI file going stale?',
      answer: 'It compares the spec\'s method-and-path pairs with the router\'s real routes in both directions, failing for an undocumented route or a documented one that does not exist.',
    },
  ],
  exercises: [
    {
      title: 'Add a PATCH that changes only the price',
      prompt:
        'Add `PATCH /products/{id}` that accepts `{"price_cents": 1234}` and changes **only** the price of a product the caller owns. Reject unknown fields with 400, a non-positive price with 422, and another seller with 404. Add the route to `openapi.yaml` and confirm the contract test still passes.',
      hints: [
        'Use a tiny input struct with one field so unknown fields are rejected by `DisallowUnknownFields`.',
        'The store method is `UPDATE products SET price_cents = $3, updated_at = now() WHERE id = $1 AND seller_id = $2 RETURNING ...`.',
        'Add `patch:` under `/products/{id}` in the YAML with 200, 404 and 422 responses, or the contract test will fail.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/httpapi/products_patch.go',
          code: `type priceInput struct {
	PriceCents int64 \`json:"price_cents"\`
}

// PriceSetter is the one thing patchPrice needs from the catalog.
type PriceSetter interface {
	SetPrice(ctx context.Context, id, sellerID string, cents int64) (catalog.Product, error)
}

func patchPrice(c PriceSetter) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		claims, _ := ClaimsFrom(r.Context())
		var in priceInput
		if !decode(w, r, &in) {
			return
		}
		if in.PriceCents <= 0 {
			WriteJSON(w, http.StatusUnprocessableEntity, map[string]any{
				"error":  "invalid product",
				"fields": map[string]string{"price_cents": "must be greater than 0"},
			})
			return
		}
		p, err := c.SetPrice(r.Context(), chi.URLParam(r, "id"), claims.Sub, in.PriceCents)
		if errors.Is(err, catalog.ErrNotFound) {
			WriteError(w, http.StatusNotFound, "product not found")
			return
		}
		if err != nil {
			WriteError(w, http.StatusInternalServerError, "internal error")
			return
		}
		WriteJSON(w, http.StatusOK, p)
	}
}`,
        },
      ],
      explanation:
        'A partial update gets its own narrow input type, so the only field it can change is the one you named. The contract test forces you to document the new route in the same change.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'Product endpoints in your marketplace returning the right status codes, a field-level 422 body, strict decoding, a served /openapi.yaml, and a contract test that fails when the router and the spec disagree.',
    minutes: 90,
    steps: [
      'Implement `GET /products`, `GET /products/{id}`, and the seller-only `POST`, `PUT` and `DELETE` with a shared `decode` helper that caps the body and rejects unknown fields.',
      'Write `Validate()` returning one message per bad field and test the 422 body for three bad fields at once.',
      'Write `openapi.yaml`, embed it, serve it at `/openapi.yaml`, and write the contract test with `chi.Walk`.',
      'Break the contract on purpose by adding an undocumented route, read the failure, then fix it by documenting the route.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A client sends valid JSON with price_cents set to -5. Which status is the best fit?',
      ['422', '400', '500', '409'],
      0,
      'The request was read fine but its content breaks a rule. 400 is for requests that cannot be parsed.',
    ),
    q(
      undefined,
      'POST /products succeeds. What should the response contain?',
      [
        'Status 200 and an empty body so the client re-fetches it',
        'Status 204 and the new id in a custom response header',
        'Status 201, a Location header and the stored product body',
        'Status 202 because the creation continues in the background',
      ],
      2,
      '201 with Location is the convention for a created resource, and returning the stored product saves a round trip.',
    ),
    q(
      'Spot the bug',
      'What can a malicious seller do with this handler?',
      [
        'Create a product with a negative price in the request body',
        'Send an oversized body to exhaust the server memory buffer',
        'Create a product that belongs to a different seller by id',
        'Send a description longer than the database column allows',
      ],
      2,
      'Decoding straight into Product lets the client set seller_id. Use a narrow Input type and take the seller from the token.',
      `func create(w http.ResponseWriter, r *http.Request) {
	var p catalog.Product // has ID, SellerID, CreatedAt, Name, ...
	json.NewDecoder(r.Body).Decode(&p)
	store.Insert(r.Context(), p)
	w.WriteHeader(http.StatusCreated)
}`,
    ),
    q(
      undefined,
      'Why does the decode helper call DisallowUnknownFields?',
      [
        'It speeds up decoding by skipping the reflection step',
        'It lets a typo or smuggled field become an error, not ignored',
        'It is required before MaxBytesReader can limit the body size',
        'It converts every number in the JSON body into an integer',
      ],
      1,
      'Unknown fields usually mean a client bug or an attempt to set something unintended. Failing loudly is safer than ignoring.',
    ),
    q(
      undefined,
      'The router serves a route that the OpenAPI file does not mention. What does the contract test do?',
      [
        'It adds the route to the spec file automatically for you',
        'It logs a warning and lets the build pass this one time',
        'It fails the build, naming the undocumented route clearly',
        'It removes the route from the router at the start of tests',
      ],
      2,
      'The test checks both directions, so an undocumented route and a documented-but-missing route each fail.',
    ),
    q(
      undefined,
      'Which of these requests is safe for a client to retry after a network timeout?',
      [
        'POST /products with a new product body and no extra key',
        'POST /orders that charges the card and creates the order',
        'PUT /products/7 that replaces the product with given values',
        'POST /payments that sends money to another account at once',
      ],
      2,
      'PUT is idempotent, so a repeat leaves the same state. The POSTs may create duplicates unless an idempotency key is used.',
    ),
  ],
};
