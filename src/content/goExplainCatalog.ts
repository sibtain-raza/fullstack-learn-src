import type { GoExplanation } from './goExplain';

/** Phase 2: Catalog and data. Plain English, for readers who know basic coding but little Go. */
export const catalogExplanations: GoExplanation[] = [
  {
    key: '5do4b',
    starts: 'func TestAColumnThatDependsOnPartOfTheKeyBelongsInItsOwnTable(t *testing.T) {',
    points: [
      {
        snippet: `c, ctx := conn(t)`,
        why: `A helper gives the test one database connection and a context. Using a single connection matters because TEMP tables exist only for the connection that created them. The test also leaves nothing behind in the real tables.`,
        guide: 'testing',
      },
      {
        snippet: `c.Exec(ctx, \`UPDATE ol SET product_name='Standing desk' WHERE order_id=1\`)`,
        why: `Text between backticks is a raw string, so it can hold quotes and span lines without escaping. The test breaks the data on purpose: only one of the two rows is renamed, so one product now has two names.`,
        guide: 'strings',
      },
      {
        snippet: `if n := count(t, c, \`SELECT count(DISTINCT product_name) FROM ol WHERE product_id=5\`); n != 2 {`,
        why: `A short statement before the condition runs the query and tests the answer in one line. The variable n exists only inside this if. The test proves the problem is real before it shows the fix.`,
        guide: 'variables',
      },
      {
        snippet: `var pe *pgconn.PgError
if !errors.As(err, &pe) || pe.Code != "23503" {`,
        why: `errors.As checks whether the error is a database error and, if so, copies it into pe. That is why we pass &pe, the address of the variable. The code 23503 means a foreign key was violated, which proves the database itself refused the bad row.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: 'a6rgmq',
    starts: 'func TestSKUIsUniqueButOptional(t *testing.T) {',
    points: [
      {
        snippet: `s := Store{Pool: dbtest.Pool(t)}`,
        why: `A struct literal with a named field. dbtest.Pool gives a clean, migrated test database, and the test is skipped when none is configured. The Store is the same code production uses, so the test checks the real thing.`,
        guide: 'structs',
      },
      {
        snippet: `p1, _ := s.Create(ctx, a, Input{Name: "one", PriceCents: 100, Stock: 1})`,
        why: `Create returns a product and an error. In a test setup where failure is not expected, the underscore ignores the error. Never do this in production code.`,
        guide: 'functions',
      },
      {
        snippet: `s.Pool.Exec(ctx, \`UPDATE products SET sku = 'ABC' WHERE id = $1\`, p1.ID)`,
        why: `$1 is a placeholder. The value p1.ID is sent to the database separately from the SQL text, so it can never be mistaken for SQL. This is the main protection against SQL injection.`,
        guide: 'strings',
      },
      {
        snippet: `if !errors.As(err, &pgErr) || pgErr.Code != "23505" {`,
        why: `Code 23505 means a unique constraint was broken. The test passes only when setting the same SKU on a second product fails with exactly that code. Two products with no SKU are fine, which is what "optional" means.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: '113hf56',
    starts: 'const columns = ',
    points: [
      {
        snippet: `const columns = \`id, seller_id, name, ...\``,
        why: `The column list is written once as a constant, so every query selects the same columns in the same order. That order must match the Scan call below, so keeping them close avoids a hard-to-find mismatch.`,
        guide: 'constants',
      },
      {
        snippet: `func scan(row pgx.Row) (Product, error) {
	var p Product
	err := row.Scan(&p.ID, &p.SellerID, ...)`,
        why: `Scan copies each database column into a Go variable, so it needs the address of each one (the & signs). The order must match the SELECT. pgx.Row is an interface, so this one function serves several queries.`,
        guide: 'pointers',
      },
      {
        snippet: `if errors.Is(err, pgx.ErrNoRows) {
	return Product{}, ErrNotFound
}`,
        why: `The database library has its own "no rows" error. We translate it into our own ErrNotFound, so callers do not depend on pgx. Only this package knows which database library it uses.`,
        guide: 'errors',
      },
      {
        snippet: `WHERE id = $1 AND seller_id = $2 RETURNING `,
        why: `The update matches only when the product id and the owner both match. Someone else's product, or a product that does not exist, changes zero rows, and the caller sees the same ErrNotFound for both. RETURNING sends the new row back in the same round trip.`,
        guide: 'errors',
      },
      {
        snippet: `\`UPDATE products SET ... RETURNING \` + columns,`,
        why: `A plus joins two strings. This is safe because both parts are constants that we wrote, never text from a user. User values always go through $1, $2 placeholders.`,
        guide: 'strings',
      },
    ],
  },
  {
    key: '5wz53h',
    starts: 'type counter struct{ n atomic.Int64 }',
    points: [
      {
        snippet: `type counter struct{ n atomic.Int64 }`,
        why: `A counter that is safe to use from several goroutines at once. atomic.Int64 adds without needing a mutex, because the add is done in one indivisible step.`,
        guide: 'sync',
      },
      {
        snippet: `func (c *counter) TraceQueryStart(ctx context.Context, _ *pgx.Conn, _ pgx.TraceQueryStartData) context.Context {`,
        why: `pgx calls this method before every query, if we plug the counter in as its tracer. The counter fits because it has the methods pgx expects, with no "implements" needed. The underscores mean we ignore those two arguments.`,
        guide: 'interfaces',
      },
      {
        snippet: `func (c *counter) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}`,
        why: `The interface asks for two methods, and we only care about the start. An empty method body satisfies the second one. Parameter names can be left out when you do not use them.`,
        guide: 'interfaces',
      },
      {
        snippet: `SELECT p.id, p.name, p.price_cents, u.email
FROM products p JOIN users u ON u.id = p.seller_id`,
        why: `One query joins products with their sellers, so the database does the matching. The slow alternative asks for the seller once per product, which is the N+1 problem. The test counts queries and expects exactly 1.`,
      },
      {
        snippet: `defer rows.Close()`,
        why: `Rows hold a database connection until they are closed. defer closes them when the function ends, on every path including errors. Forgetting this slowly uses up the connection pool.`,
        guide: 'defer',
      },
      {
        snippet: `return out, rows.Err()`,
        why: `rows.Next() also stops when something goes wrong halfway. rows.Err() reports that problem. Without this line a half-read result would look like a complete one.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: 'r5njr9',
    starts: '// Input is what a seller may set. Everything else (id, seller, timestamps) is decided by the server.',
    points: [
      {
        snippet: `type Input struct {
	Name        string \`json:"name"\``,
        why: `Input has only the fields a seller is allowed to set. The id, the owner and the time are not here, so a client cannot send them and cannot pretend to be another seller. The tags in backticks set the JSON names.`,
        guide: 'json',
      },
      {
        snippet: `func (in Input) Validate() map[string]string {
	problems := map[string]string{}`,
        why: `The function returns a map from field name to message. A client can then fix every mistake in one go, instead of one error at a time. An empty map means everything is fine.`,
        guide: 'slices-maps',
      },
      {
        snippet: `if n := len([]rune(in.Name)); n < 1 || n > 120 {`,
        why: `len on a string counts bytes. A name with accents or emoji uses more bytes than characters. Converting to []rune counts real characters, so the limit means what a person expects.`,
        guide: 'strings',
      },
      {
        snippet: `if in.PriceCents <= 0 {`,
        why: `Prices are whole numbers of cents, never decimals, because decimal money gives rounding errors. The check refuses zero and negative prices, which would let someone sell for free.`,
        guide: 'variables',
      },
    ],
  },
  {
    key: '1gkuqm9',
    starts: 'type priceInput struct {',
    points: [
      {
        snippet: `type PriceSetter interface {
	SetPrice(ctx context.Context, id, sellerID string, cents int64) (catalog.Product, error)
}`,
        why: `The handler needs only one thing from the catalog, so the interface has one method. A test can pass a tiny fake that has SetPrice, and no database is needed. Small interfaces are easy to fake.`,
        guide: 'interfaces',
      },
      {
        snippet: `func patchPrice(c PriceSetter) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {`,
        why: `patchPrice builds a handler and takes its dependency as an argument. The inner function is a closure that remembers c. This is how Go passes things to handlers without global variables.`,
        guide: 'closures',
      },
      {
        snippet: `claims, _ := ClaimsFrom(r.Context())`,
        why: `The authentication middleware already verified the token and stored the user in the request context. Here we read the user back. The underscore ignores the "found" flag, because this route always sits behind that middleware.`,
        guide: 'context',
      },
      {
        snippet: `if !decode(w, r, &in) {
	return
}`,
        why: `decode reads and checks the JSON body, and writes the error response itself when it fails. It returns false in that case, and we must return at once, or the handler would carry on with empty data.`,
        guide: 'json',
      },
      {
        snippet: `WriteJSON(w, http.StatusUnprocessableEntity, map[string]any{`,
        why: `422 means the request was well formed but the values are not acceptable. A map[string]any is a flexible object for a response with mixed value types. The fields entry says exactly which field is wrong.`,
        guide: 'http',
      },
      {
        snippet: `p, err := c.SetPrice(r.Context(), chi.URLParam(r, "id"), claims.Sub, in.PriceCents)`,
        why: `The seller id comes from the verified token (claims.Sub), never from the request body. The product id comes from the URL. Passing the owner into the query is what stops one seller changing another seller's price.`,
        guide: 'context',
      },
      {
        snippet: `if err != nil {
	WriteError(w, http.StatusInternalServerError, "internal error")`,
        why: `For an unexpected error we answer with a short generic message. The real details go to the log, not to the client, because error text can reveal how the system works.`,
        guide: 'errors',
      },
    ],
  },
  {
    key: '1qr7m17',
    starts: '// Load returns a thunk. The engine runs the thunks of one level only after all siblings are resolved,',
    points: [
      {
        snippet: `func (l *Loader) Load(ctx context.Context, id string) func() (interface{}, error) {`,
        why: `Load does not fetch anything yet. It returns a function (a thunk) that the engine calls later. Because functions are values in Go, we can hand back the work to do instead of doing it now.`,
        guide: 'functions',
      },
      {
        snippet: `l.pending[id] = struct{}{}`,
        why: `A map with empty struct values is how Go writes a set: we only care whether a key is there. struct{} uses no memory. The ids we want are collected here until one batch fetches them all.`,
        guide: 'slices-maps',
      },
      {
        snippet: `l.mu.Lock()
defer l.mu.Unlock()`,
        why: `Several fields may resolve at the same time, and they share the cache and the pending set. The mutex lets one at a time through. defer unlocks on every path.`,
        guide: 'sync',
      },
      {
        snippet: `ids := make([]string, 0, len(l.pending))
for k := range l.pending {
	ids = append(ids, k)
}`,
        why: `We turn the keys of the set into a list. make with a length of 0 and a capacity prepares enough room, so append does not have to grow the list again. Ranging over a map with one variable gives the keys.`,
        guide: 'slices-maps',
      },
      {
        snippet: `got, err := l.src.ByIDs(ctx, ids) // ONE query for everything asked for`,
        why: `This is the whole point: thirty products from three sellers cost one database call for three ids, not thirty calls. Then every waiting thunk reads its answer from the cache.`,
      },
    ],
  },
  {
    key: '1hkhkbp',
    starts: 'func Cost(query string) (int, error) {',
    points: [
      {
        snippet: `var walk func(ss *ast.SelectionSet)
walk = func(ss *ast.SelectionSet) {`,
        why: `A function that calls itself must already have a name when its body is written. So the variable is declared first, and the function is assigned to it on the next line. This is how you write a recursive function inside a function.`,
        guide: 'closures',
      },
      {
        snippet: `f, ok := s.(*ast.Field)
if !ok {
	continue
}`,
        why: `Each selection can be a different kind of thing. The two-value type assertion asks "is this a Field?" and gives ok. If not, continue skips to the next one. The one-value form would crash on a wrong type.`,
        guide: 'type-switch',
      },
      {
        snippet: `if f.Name.Value == "products" {
	n := 10`,
        why: `We charge a query for the number of rows it can fetch. Aliases do not hide it, because the parsed tree still holds the real field name. The default of 10 applies when the client gives no number.`,
        guide: 'variables',
      },
      {
        snippet: `if iv, ok := a.Value.(*ast.IntValue); ok {
	n, _ = strconv.Atoi(iv.Value)
}`,
        why: `We check the value is a whole number, then convert the text to an int. Atoi returns the number and an error, and here the error is ignored because the parser already guarantees digits. This is a deliberate choice, not an accident.`,
        guide: 'errors',
      },
      {
        snippet: `walk(f.SelectionSet)`,
        why: `The function calls itself on the children of each field, so a query nested many levels deep is counted too. Recursion is natural for tree-shaped data like a query.`,
      },
    ],
  },
  {
    key: '122qzmf',
    starts: '// List returns up to limit products newest first, starting after the cursor (nil for the first page).',
    points: [
      {
        snippet: `func (s Store) List(ctx context.Context, after *Cursor, limit int) ([]Product, error) {`,
        why: `after is a pointer, so nil can mean "no cursor, this is the first page". A plain struct could not be empty in that way. A pointer is a good way to say "this value is optional".`,
        guide: 'nil',
      },
      {
        snippet: `var rows pgx.Rows
var err error`,
        why: `Both branches of the if assign these two variables, so they are declared before it. If they were created with := inside each branch, they would disappear at the closing brace.`,
        guide: 'variables',
      },
      {
        snippet: `WHERE (created_at, id) < ($1, $2)
ORDER BY created_at DESC, id DESC LIMIT $3`,
        why: `This is keyset pagination: ask for the rows after the last one you saw. The database jumps straight there using an index, so page 1000 costs the same as page 1. The id is added to the sort so two rows with the same time have a stable order.`,
      },
      {
        snippet: `\`SELECT \`+columns+\` FROM products ...\``,
        why: `The pieces joined with + are all constants, so this is safe. The values that change, such as the cursor and the limit, are passed as $1, $2 and $3.`,
        guide: 'strings',
      },
      {
        snippet: `defer rows.Close()`,
        why: `Rows keep a connection busy until closed. defer closes them on every exit path, so an early return can never leak a connection.`,
        guide: 'defer',
      },
    ],
  },
  {
    key: '91xi80',
    starts: 'type sqlRecorder struct {',
    points: [
      {
        snippet: `type sqlRecorder struct {
	mu  sync.Mutex
	sql []string
}`,
        why: `A recorder that remembers every SQL statement the database library runs. The mutex is needed because queries can run from several goroutines, and appending to a slice from two places at once is a data race.`,
        guide: 'sync',
      },
      {
        snippet: `r.sql = append(r.sql, d.SQL)`,
        why: `append returns the (possibly new) slice, so the result is always stored back into the variable. Forgetting the assignment is a classic Go mistake that loses the item.`,
        guide: 'slices-maps',
      },
      {
        snippet: `func TestListNeverUsesOffset(t *testing.T) {`,
        why: `A test that guards a rule rather than a result: pagination must never use OFFSET, because OFFSET gets slower the deeper the page. If someone changes the query later, this test fails.`,
        guide: 'testing',
      },
      {
        snippet: `_, _ = s.List(ctx, nil, 10)
_, _ = s.List(ctx, &Cursor{...}, 10)`,
        why: `We call both forms, the first page and a later page, and ignore the results because only the SQL matters here. &Cursor{...} creates a Cursor and passes its address in one step.`,
        guide: 'pointers',
      },
      {
        snippet: `if strings.Contains(strings.ToUpper(stmt), "OFFSET") {`,
        why: `Converting to upper case first means the check also catches "offset" and "Offset". A test for a forbidden word should not be fooled by a different spelling.`,
        guide: 'strings',
      },
    ],
  },
];
