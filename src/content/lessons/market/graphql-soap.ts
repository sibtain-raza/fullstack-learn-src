import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const graphqlSoap: LessonSource = {
  id: 'mk-graphql-soap',
  title: 'GraphQL beside REST: one flexible query, a batching loader that stops N+1, depth limits, and why SOAP still exists',
  level: 'Intermediate',
  summary:
    'Expose the catalog over GraphQL so a client asks for exactly the fields it needs, then make it safe and fast: a per-request loader that turns thirty seller lookups into one query, limits on page size and nesting depth, and schema validation that refuses unknown fields. Compare the same question asked of REST, GraphQL and a SOAP service, with measured sizes.',
  objectives: [
    'Explain what GraphQL solves (over- and under-fetching) and what it costs compared with REST',
    'Build a schema and resolvers in Go, and batch child lookups with a per-request loader',
    'Protect a GraphQL endpoint with argument limits, a depth limit and schema validation',
    'Describe SOAP, WSDL and faults, and when an integration still needs them',
  ],
  sections: [
    {
      heading: 'The problem GraphQL answers',
      paragraphs: [
        'REST gives each resource a URL: `/products/p1`, `/sellers/s1`. That is simple and cacheable, and it has two familiar problems. **Over-fetching**: the product page needs a name and a price but the endpoint returns twenty fields. **Under-fetching**: a list page needs each product with its seller\'s name, so the client makes one request for the list and then one per product for the seller, which is the N+1 problem again, now over the network on a phone. You can add endpoints for each screen, but then the API team spends its time shaping responses for the front end.',
        '**GraphQL** inverts the arrangement. The server publishes a **schema**, a typed description of what exists and how it connects. The client sends a **query** naming the fields it wants, and the server returns exactly that shape: `{ products(first: 30) { id name seller { email } } }` gets thirty products with only their id, name and seller email, in one request. There is one endpoint, `POST /graphql`, and the schema is checked before anything runs, so asking for a field that does not exist (`password`) is a validation error, not a leak or a crash.',
        'It is not free. HTTP caching is harder because every request is a POST to one URL. Authorisation must be enforced per field, not per URL. A client can write an expensive query, so the server must limit what is allowed. Errors are reported in the body with status 200, so monitoring must look inside responses. GraphQL is a good fit when many different clients need different views of the same graph of data; a simple service with one client is often better served by plain REST, and the two coexist happily in one system.',
      ],
    },
    {
      heading: 'Building it in Go, and the N+1 trap',
      paragraphs: [
        'The package `internal/gql` uses `graphql-go`. The schema has a `Product` object (id, name, priceCents, seller), a `Seller` object (id, email) and two query fields: `products(first: Int)` and `product(id: ID!)`. A resolver is a function for one field. `products` calls a `Products` port that the catalog store implements; `seller` on a product is where trouble starts. The obvious resolver looks up the seller of each product when the field is requested, so 30 products produce 30 seller queries. We kept a test that does exactly that, using a fake that counts calls, and it records 30 calls for 30 products. This is the N+1 problem inherited from the earlier query-plans lesson, now hiding behind a clean API.',
        'The cure is a **batching loader**. The seller resolver does not fetch; it calls `loader.Load(id)`, which records the id and returns a **thunk**, a function the engine calls later. `graphql-go` runs all thunks of one level only after every sibling field of that level has been resolved, so by the time the first thunk runs the loader knows all the ids the request needs. It makes **one** call, `ByIDs(ids)`, which the identity store implements as `SELECT ... WHERE id = ANY($1::uuid[])`, and every thunk reads from the result. In our test 30 products from 3 distinct sellers caused exactly **1** seller query asking for **3** ids. A mutation check proved the test is real: forcing each thunk to run immediately gave 3 queries (one per distinct seller, thanks to the loader\'s cache); with 30 distinct sellers it would be 30. A query that does not ask for `seller` at all costs **zero** seller queries, because nothing was requested.',
        'One rule about loaders: **make a new one for each request**. A loader caches, and a loader shared between requests would serve one user\'s data to another and never see updates. The code builds it inside `Do` and passes it through the context. The Postgres test then ran the whole stack against a real database with 12 products and 3 sellers and confirmed one batch.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/gql/gql.go',
          code: `// Load returns a thunk. The engine runs the thunks of one level only after all siblings are resolved,
// so by the time the first runs, every id is known and one query serves them all.
func (l *Loader) Load(ctx context.Context, id string) func() (interface{}, error) {
	l.mu.Lock()
	if _, ok := l.cache[id]; !ok {
		l.pending[id] = struct{}{}
	}
	l.mu.Unlock()
	return func() (interface{}, error) {
		l.mu.Lock()
		defer l.mu.Unlock()
		if len(l.pending) > 0 {
			ids := make([]string, 0, len(l.pending))
			for k := range l.pending {
				ids = append(ids, k)
			}
			got, err := l.src.ByIDs(ctx, ids) // ONE query for everything asked for
			if err != nil {
				return nil, err
			}
			l.Batches++
			for k, v := range got {
				l.cache[k] = v
			}
			l.pending = map[string]struct{}{}
		}
		return l.cache[id], nil
	}
}`,
        },
      ],
      walkthrough: {
        title: 'One query, one seller lookup',
        steps: [
          'The client sends `{ products(first: 30) { id name seller { email } } }`. The handler decodes the JSON body (limited to 16 KB) and calls `Do` with a fresh loader.',
          '`Do` measures the query\'s nesting depth (3) against the limit and parses it; then the engine validates every field against the schema before running anything.',
          'The `products` resolver checks `first` is between 1 and 50 and returns 30 products from one SQL query. For each product the `seller` resolver calls `Load(sellerID)` and returns a thunk; nothing has hit the database yet.',
          'The engine finishes the sibling fields and then runs the first thunk. The loader sees three distinct pending ids, makes one `ByIDs` call, caches the three sellers, and clears the pending set.',
          'The remaining 29 thunks read from the cache. The response contains 30 products with their seller emails after two SQL queries in total, and the handler answers 200 with the data.',
        ],
      },
    },
    {
      heading: 'Keeping it safe, and what SOAP is',
      paragraphs: [
        'Because the client writes the query, you must limit it. Three limits are in the code, each with a test. **Argument limits**: `first` must be between 1 and 50, so `first: 100000` returns an error instead of a million rows. **Depth limit**: a schema with cycles (a product has a seller, a seller has products) lets a hostile client nest as deep as it likes; `Depth` parses the query and refuses anything nested deeper than the configured limit before executing it; with the limit set to 4, our test showed a seven-level query rejected with `query is nested 7 levels deep, the limit is 4`. **Validation**: asking for `password` fails with `Cannot query field "password"`, so the schema is also a whitelist of what may leave. Production systems add **query cost analysis**, persisted queries (clients send an id of an approved query) and per-field authorisation, and they disable **introspection** (the feature that lets anyone list the whole schema) for public endpoints if the schema should not be advertised.',
        'The handler follows GraphQL conventions: it accepts only POST (405 otherwise), answers 400 for a body that is not JSON, and answers **200 with an `errors` array** for query failures, because the HTTP exchange itself worked. Clients and dashboards must therefore inspect the body; counting only 5xx would show a perfectly healthy graph while every query fails.',
        '**SOAP** is the older style you will still meet in banks, insurers and government systems. A SOAP call is always an HTTP POST to one URL carrying an XML **envelope**; the shape of every operation is described in a **WSDL** document, from which clients are generated, and failures come back as a **Fault** element, conventionally with HTTP status 500. Its strengths are strict contracts, standard extensions for security and transactions, and tooling in enterprise languages. Its cost is verbosity. The package `internal/soapdemo` answers the question "what is the price of p1?": the SOAP request is **211 bytes**, the response **276 bytes**, and the same answer as JSON is **31 bytes**. You rarely choose SOAP for a new service, but you will integrate with one, and then you write a small client using `encoding/xml` and treat the WSDL as the specification.',
        'A practical comparison. **REST**: resource URLs, HTTP caching, simple, many small endpoints. **GraphQL**: one endpoint, client-shaped responses, great for varied clients, needs limits and per-field authorisation. **gRPC** (Phase 9): binary, typed, fast, for service-to-service calls. **SOAP**: XML contracts for legacy enterprise integration. They are tools for different jobs, and a marketplace can reasonably expose REST publicly, GraphQL to its own web and mobile apps, gRPC internally and SOAP only where a partner requires it.',
      ],
      callout: {
        tone: 'warn',
        title: 'Authorise fields, not endpoints',
        body: 'With one URL for everything, a check at the endpoint says nothing about which fields the caller may read. Put the authorisation check inside each resolver (or in the loader), and test that a buyer cannot read a seller\'s private fields by asking for them.',
      },
    },
  ],
  takeaways: [
    'GraphQL lets a client name the fields it wants, which removes over-fetching and N+1 round trips from the client side.',
    'A per-request batching loader returned thunks, so 30 products from 3 sellers cost 1 seller query asking for 3 ids; a naive resolver costs 30.',
    'Limit what clients may ask: page size (first at most 50), nesting depth, and schema validation; consider cost analysis and disabling introspection.',
    'GraphQL answers 200 with errors in the body, so monitor inside responses and authorise per field.',
    'SOAP wraps every call in an XML envelope with a WSDL contract and Faults; the same answer was 276 bytes against 31 bytes of JSON, and you meet it in legacy integrations.',
  ],
  recall: [
    {
      prompt: 'What are over-fetching and under-fetching?',
      answer: 'Receiving more fields than needed, or needing extra requests to get related data; GraphQL lets one query ask for exactly the shape required.',
    },
    {
      prompt: 'How does the loader turn 30 seller lookups into one?',
      answer: 'Resolvers return thunks that record ids; the first thunk to run fetches all pending ids in one query and the rest read the cache.',
    },
    {
      prompt: 'Why create the loader per request?',
      answer: 'It caches, so a shared loader would show one user\'s data to another and never see updates.',
    },
    {
      prompt: 'Why must monitoring look inside GraphQL responses?',
      answer: 'Failures come back as HTTP 200 with an errors array, so status codes alone hide failed queries.',
    },
  ],
  exercises: [
    {
      title: 'Add a query cost limit',
      prompt:
        'Depth is not the only way to hurt a server: `products(first: 50) { seller { id } }` asked many times in one query (using aliases) multiplies the work. Write `Cost(query string) (int, error)` that adds, for each `products` field, its `first` argument (default 10), and make `Do` refuse queries costing more than 100. Test that one request with `first: 50` passes and a query with three aliased `products(first: 50)` fields is refused.',
      hints: [
        'Walk the parsed document like Depth does and look for fields named `products`, reading the `first` argument value from the AST.',
        'Aliased fields still carry the original field name in `Name.Value`, so check that, not the alias.',
        'Add the check next to the depth check in Do and return a formatted error.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/gql/gql.go',
          code: `func Cost(query string) (int, error) {
	doc, err := parser.Parse(parser.ParseParams{Source: source.NewSource(&source.Source{Body: []byte(query)})})
	if err != nil {
		return 0, err
	}
	total := 0
	var walk func(ss *ast.SelectionSet)
	walk = func(ss *ast.SelectionSet) {
		if ss == nil {
			return
		}
		for _, s := range ss.Selections {
			f, ok := s.(*ast.Field)
			if !ok {
				continue
			}
			if f.Name.Value == "products" {
				n := 10
				for _, a := range f.Arguments {
					if a.Name.Value == "first" {
						if iv, ok := a.Value.(*ast.IntValue); ok {
							n, _ = strconv.Atoi(iv.Value)
						}
					}
				}
				total += n
			}
			walk(f.SelectionSet)
		}
	}
	for _, def := range doc.Definitions {
		if op, ok := def.(*ast.OperationDefinition); ok {
			walk(op.SelectionSet)
		}
	}
	return total, nil
}`,
        },
      ],
      explanation:
        'Cost analysis charges a query for the rows it can touch, not for how it is written, so aliases cannot be used to multiply work past the limit.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A GraphQL endpoint over your catalog with products and sellers, a per-request batching loader backed by one ANY-array query, argument and depth limits, schema validation tests, a Postgres integration test proving one seller query for twelve products, and a small SOAP service used to compare payload sizes with JSON.',
    minutes: 110,
    steps: [
      'Define the schema (Product, Seller, products and product queries) and the Products and Sellers ports; write the naive seller resolver and a test that counts 30 lookups for 30 products.',
      'Replace it with the loader and thunks; assert one batch for 30 products and zero when seller is not requested; break it on purpose to see the test fail.',
      'Add the argument limit, depth limit and validation tests, then the HTTP handler returning 200 with errors, 400 for bad JSON and 405 for GET.',
      'Write the SOAP envelope types and handler with a Fault; measure request, SOAP response and JSON response sizes and write down what you would use for a new partner API.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A GraphQL query for 30 products asks for each seller. Without batching, how many seller queries does a naive resolver make?',
      [
        'Thirty, one for each product, which is the N+1 problem hiding behind the API',
        'One, because the database combines the lookups when the query is sent to it',
        'Three, because GraphQL groups the products by seller before it resolves them',
        'Zero, because the seller is cached inside the product the first time it loads',
      ],
      0,
      'Each product resolves its seller separately unless a loader collects the ids and fetches them together.',
    ),
    q(
      undefined,
      'Why must a batching loader be created per request?',
      [
        'It caches results, so a shared loader would leak one user\'s data to another',
        'The loader holds a database connection that cannot be shared between requests',
        'GraphQL forbids a function from being called by more than one request at a time',
        'A new loader is faster to create than looking up an existing one by its key',
      ],
      0,
      'A cache shared across requests can serve stale or foreign data. Per-request scope keeps it correct and private.',
    ),
    q(
      undefined,
      'A GraphQL query fails validation. What status code does the server normally return?',
      [
        '200, with the problems listed in the errors array of the response body',
        '500, because a query the server cannot run is an internal server failure',
        '404, because the requested field could not be found by the schema checks',
        '204, because there is no data to return when the validation has failed',
      ],
      0,
      'The HTTP exchange succeeded, so GraphQL reports query errors in the body. Monitoring must inspect it.',
    ),
    q(
      'Spot the bug',
      'What can a hostile client do to this endpoint?',
      [
        'Request a huge page and deeply nested fields, because no limits are applied',
        'Read the password field, because the schema lists every column of the table',
        'Send a query as a GET request, because the handler accepts every method',
        'Make the loader return stale data, because it is created for every request',
      ],
      0,
      'Without an argument limit and a depth limit, one request can ask for an unbounded amount of work.',
      `func Do(ctx context.Context, schema graphql.Schema, sellers Sellers, query string) *graphql.Result {
	l := NewLoader(sellers)
	ctx = context.WithValue(ctx, ctxKey{}, l)
	return graphql.Do(graphql.Params{Schema: schema, RequestString: query, Context: ctx})
}

// resolver: first := rp.Args["first"].(int); return p.List(ctx, first)`,
    ),
    q(
      undefined,
      'For the same question, a SOAP response was 276 bytes and the JSON answer 31 bytes. Why such a gap?',
      [
        'SOAP wraps the data in an XML envelope with namespaces and element names',
        'SOAP compresses the data less than JSON because it is sent as binary text',
        'SOAP carries the whole WSDL contract inside of every response it sends out',
        'SOAP always includes the request again so the caller can match the answer',
      ],
      0,
      'The envelope, namespaces and repeated element names add bytes that a compact JSON object does not need.',
    ),
    q(
      undefined,
      'Which is the best use of GraphQL in the marketplace?',
      [
        'Serving the web and mobile apps, which need different views of the same data',
        'Carrying the calls between the gateway and the payments service at high speed',
        'Receiving signed webhooks from the payment provider with strict contracts',
        'Replacing the object store so that images are returned through the schema',
      ],
      0,
      'GraphQL shines when several clients need different shapes of one graph; internal calls fit gRPC and webhooks fit plain HTTP.',
    ),
  ],
};
