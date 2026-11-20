export interface GoGuideTopic {
  id: string;
  title: string;
  /** One or two plain sentences: the idea. */
  idea: string;
  /** Things to remember, one short sentence each. */
  remember: string[];
  /** A tiny example. */
  example?: string;
}

/** The Go survival guide: what a reader new to Go needs to keep in mind. Explanations link here by id. */
export const goGuide: GoGuideTopic[] = [
  {
    id: 'packages',
    title: 'Packages and imports',
    idea: 'Go code is grouped into packages. A package is a folder of .go files that all start with the same `package` line. You use another package by importing it.',
    remember: [
      'A name that starts with a capital letter (`Server`) can be used by other packages. A lowercase name (`server`) is private to its own package.',
      'The folder name `internal` is special: only code inside the parent folder can import it. This keeps your private code private.',
      'An import you do not use is a compile error. So is a variable you declare and never use. Go is strict on purpose.',
      '`package main` with a `func main()` is a program you can run. Every other package is a library.',
    ],
    example: `package shipping // every file in this folder says this

import (
	"errors"        // from the standard library
	"market/internal/db" // from our own module
)`,
  },
  {
    id: 'variables',
    title: 'Variables and zero values',
    idea: 'A variable always has a value. If you do not give one, Go uses the zero value for its type, so nothing is ever "uninitialised".',
    remember: [
      '`x := 5` declares and sets a variable inside a function. `var x int` declares it with its zero value.',
      'Zero values: `0` for numbers, `""` for strings, `false` for booleans, `nil` for pointers, slices, maps, interfaces and functions.',
      'Good Go designs make the zero value useful, so a struct works without a special setup step.',
      '`:=` can only be used inside functions. At the top of a file, use `var`.',
    ],
    example: `var count int       // 0
var name string     // ""
ready := true       // := declares and sets`,
  },
  {
    id: 'functions',
    title: 'Functions and several return values',
    idea: 'A Go function can return more than one value. The usual pattern is a result and an error.',
    remember: [
      'The last return value is often an `error`. Always check it.',
      'You can ignore a value you do not need with `_`, but ignoring an error should be a deliberate choice.',
      'Functions are values: you can store one in a variable or pass it to another function (this is how middleware and handlers work).',
      'Go has no default arguments and no function overloading. Two functions need two different names.',
    ],
    example: `func divide(a, b int) (int, error) {
	if b == 0 {
		return 0, errors.New("divide by zero")
	}
	return a / b, nil
}`,
  },
  {
    id: 'errors',
    title: 'Errors are ordinary values',
    idea: 'Go has no exceptions for normal failures. A function that can fail returns an `error`, and the caller decides what to do.',
    remember: [
      'Check right away: `if err != nil { return err }`. This looks repetitive, and it is the Go way. It makes every failure visible.',
      'Add context when you pass an error up: `fmt.Errorf("load user: %w", err)`. The `%w` keeps the original error inside.',
      'Compare errors with `errors.Is(err, ErrNotFound)`, not with `==`, because the error may be wrapped.',
      'Use `errors.As` to get a specific error type out of a wrapped error.',
      'A `nil` error means success. Never return a non-nil error together with a result you expect the caller to use.',
    ],
    example: `user, err := store.Get(ctx, id)
if errors.Is(err, ErrNotFound) {
	return http.StatusNotFound
}
if err != nil {
	return fmt.Errorf("get user %s: %w", id, err)
}`,
  },
  {
    id: 'nil',
    title: 'nil, and what it can break',
    idea: '`nil` means "points to nothing". Several types can be nil, and using one wrongly crashes the program.',
    remember: [
      'Calling a method or reading a field through a nil pointer is a panic (a crash).',
      'Reading from a nil map is fine. Writing to a nil map panics. Create maps with `make(map[string]int)` before writing.',
      'A nil slice works like an empty slice: `len` is 0 and `append` works.',
      'An interface holding a nil pointer is not itself nil. This surprises almost everyone once.',
    ],
    example: `var m map[string]int
fmt.Println(m["a"]) // 0, reading is fine
m["a"] = 1          // panic: assignment to entry in nil map`,
  },
  {
    id: 'structs',
    title: 'Structs and methods',
    idea: 'A struct groups fields together. You attach functions to it, called methods. Go has no classes.',
    remember: [
      'A method has a receiver: `func (s *Server) Start()`. Think of it as `this`, but you name it yourself.',
      'A pointer receiver (`*Server`) can change the struct. A value receiver (`Server`) works on a copy.',
      'Pick pointer receivers when the struct is large or when any method changes it, and then use them for all its methods.',
      'Structs are copied when you assign or pass them. Use a pointer when you want to share one.',
      'Create one with a literal: `Server{Addr: ":8080"}`. Name the fields so adding a field later does not break the code.',
    ],
    example: `type Counter struct{ n int }

func (c *Counter) Add() { c.n++ } // pointer receiver: changes the real Counter`,
  },
  {
    id: 'pointers',
    title: 'Pointers',
    idea: 'A pointer holds the address of a value instead of the value itself. It lets two parts of the code share and change the same thing.',
    remember: [
      '`&x` gives the address of `x`. `*p` follows a pointer to the value.',
      'There is no pointer arithmetic, so pointers in Go are much safer than in C.',
      'Go passes everything by value (a copy). Passing a pointer copies only the address, which is cheap.',
      'You rarely need pointers to numbers or strings. Use them for structs you want to share or change.',
    ],
    example: `n := 5
p := &n   // p points to n
*p = 6    // n is now 6`,
  },
  {
    id: 'slices-maps',
    title: 'Slices and maps',
    idea: 'A slice is a growing list. A map is a lookup table from keys to values. You will use both constantly.',
    remember: [
      '`append` may return a new slice. Always write `s = append(s, x)`.',
      'Slices that share the same underlying array can change each other. Copy with `copy` or `slices.Clone` when you need independence.',
      'The order of a `for range` over a map is random on purpose. Sort the keys if you need a stable order.',
      'A map is not safe to use from several goroutines at once. Protect it with a mutex.',
      'Check if a key exists with the two-value form: `v, ok := m[key]`.',
    ],
    example: `ids := []string{"a", "b"}
ids = append(ids, "c") // keep the result

stock := map[string]int{"desk": 3}
if n, ok := stock["lamp"]; !ok {
	fmt.Println("no lamp", n) // n is 0
}`,
  },
  {
    id: 'interfaces',
    title: 'Interfaces',
    idea: 'An interface lists methods. Any type that has those methods fits the interface automatically. You never write "implements".',
    remember: [
      'Keep interfaces small, often one or two methods. `io.Reader` has just one.',
      'Define an interface where it is used (the consumer), not where the type is defined.',
      'A common rule: accept interfaces, return concrete types.',
      'Interfaces are how we make code testable: tests pass a fake that has the same methods.',
      '`any` means "any type". Use it sparingly, because you lose the compiler checking.',
    ],
    example: `type Store interface {
	Get(ctx context.Context, id string) (User, error)
}
// MemStore and PGStore both have Get, so both are a Store.`,
  },
  {
    id: 'defer',
    title: 'defer',
    idea: '`defer` runs a function later, when the surrounding function ends. It is used for cleanup, so you cannot forget it.',
    remember: [
      'Deferred calls run in reverse order, last in first out.',
      'Arguments of a deferred call are worked out immediately, when the `defer` line runs.',
      'Typical uses: close a file, unlock a mutex, roll back a transaction, stop a timer.',
      'Do not defer inside a long loop: the calls pile up until the function ends.',
    ],
    example: `rows, err := db.Query(ctx, sql)
if err != nil {
	return err
}
defer rows.Close() // runs when this function returns, on every path`,
  },
  {
    id: 'panic',
    title: 'panic and recover',
    idea: 'A panic stops the normal flow and crashes the program unless something recovers it. It is for bugs, not for normal errors.',
    remember: [
      'Use `error` for things that can reasonably go wrong, like a missing user. Use panic only for "this should never happen".',
      'An HTTP server recovers panics per request, so one bad request does not kill the whole server.',
      '`recover()` only works inside a deferred function.',
      'Common panics: nil pointer use, index out of range, writing to a nil map, closing a channel twice.',
    ],
    example: `defer func() {
	if r := recover(); r != nil {
		log.Printf("recovered: %v", r)
	}
}()`,
  },
  {
    id: 'goroutines',
    title: 'Goroutines',
    idea: 'A goroutine is a function running at the same time as others. Start one with the word `go`. They are very cheap, so you can have thousands.',
    remember: [
      '`go f()` starts f and does not wait for it. Something must wait, or the program may end first.',
      'A goroutine that nobody stops is a leak. Always know how each one ends.',
      'Two goroutines touching the same data without a lock is a data race. It gives wrong results that are hard to find.',
      'Run tests with `go test -race`. It finds data races for you.',
    ],
    example: `var wg sync.WaitGroup
for _, id := range ids {
	wg.Add(1)
	go func() {
		defer wg.Done()
		process(id)
	}()
}
wg.Wait() // wait for all of them`,
  },
  {
    id: 'channels',
    title: 'Channels',
    idea: 'A channel passes values between goroutines safely. One goroutine sends, another receives.',
    remember: [
      'An unbuffered channel makes the sender wait until someone receives. A buffered channel has room for some values first.',
      'Only the sender should close a channel. Sending on a closed channel panics.',
      'A receive from a closed channel returns the zero value straight away. Use `v, ok := <-ch` to tell.',
      '`select` waits on several channels at once. It is how you combine work with a timeout or a cancel signal.',
    ],
    example: `results := make(chan int)
go func() { results <- compute() }()
fmt.Println(<-results)`,
  },
  {
    id: 'context',
    title: 'context.Context',
    idea: 'A `context` carries a deadline, a cancel signal and a few request values through a chain of function calls.',
    remember: [
      'By convention it is the first parameter and is named `ctx`: `func Get(ctx context.Context, id string)`.',
      'Pass it down to every call that does I/O (database, HTTP). When the client goes away, the work stops.',
      'Create one with a timeout: `ctx, cancel := context.WithTimeout(parent, 2*time.Second)` and always `defer cancel()`.',
      'Do not store a context in a struct. Pass it as a parameter.',
      'Put only request-scoped data in it, such as a request id. Never put optional function arguments in it.',
    ],
    example: `ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
defer cancel()
user, err := store.Get(ctx, id) // stops after 2 seconds`,
  },
  {
    id: 'sync',
    title: 'Mutexes and sync',
    idea: 'When several goroutines share data, a mutex lets only one use it at a time.',
    remember: [
      'Lock, then `defer` the unlock on the next line, so it is released on every path.',
      'Keep the locked section short. Never wait on the network while holding a lock.',
      '`sync.RWMutex` allows many readers or one writer.',
      '`sync.Once` runs something exactly once, which is handy for start-up setup.',
      'Never copy a struct that contains a mutex. Pass a pointer.',
    ],
    example: `type Cache struct {
	mu sync.Mutex
	m  map[string]string
}

func (c *Cache) Set(k, v string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.m[k] = v
}`,
  },
  {
    id: 'generics',
    title: 'Generics (type parameters)',
    idea: 'A generic function works for many types. You write the type as a placeholder in square brackets, and Go fills it in when you call the function.',
    remember: [
      'Look for square brackets after the function name, like `func First[T any](items []T) T`. T stands for "some type".',
      '`any` means the type can be anything. A tighter rule, like `comparable`, lets you use `==` on values of that type.',
      'Go works out T from the arguments, so you usually call the function without writing the brackets.',
      'Use generics when you would otherwise copy the same code for several types. For one type, plain code is simpler.',
    ],
    example: `func Keys[K comparable, V any](m map[K]V) []K {
	out := make([]K, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	return out
}`,
  },
  {
    id: 'closures',
    title: 'Functions inside functions (closures)',
    idea: 'A function can be written inside another function and use that function\'s variables. This is called a closure.',
    remember: [
      'The inner function keeps the variables alive as long as it exists.',
      'Since Go 1.22 each loop iteration has its own copy of the loop variable. In older code you will see `x := x` to get that.',
      'Middleware is built with closures: a function that takes a handler and returns a new handler.',
    ],
    example: `func withLog(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		log.Println(r.URL.Path) // uses nothing but r, but next comes from outside
		next.ServeHTTP(w, r)
	})
}`,
  },
  {
    id: 'type-switch',
    title: 'Type assertions and type switches',
    idea: 'When you hold an interface value, you can check what concrete type is inside it.',
    remember: [
      'Use the two-value form: `s, ok := v.(string)`. The one-value form panics if the type is wrong.',
      'A `switch v := x.(type)` handles several possible types in one place.',
      'If you need these a lot, a better interface is usually the real fix.',
    ],
    example: `switch v := value.(type) {
case string:
	fmt.Println("text", v)
case int:
	fmt.Println("number", v)
}`,
  },
  {
    id: 'embedding',
    title: 'Embedding',
    idea: 'You can put one struct inside another without a field name. Its fields and methods are then available on the outer struct.',
    remember: [
      'It looks like inheritance but it is composition. The inner value is still a separate thing.',
      'Embedding an interface is a common way to wrap a type and change only some methods.',
      'If two embedded types have the same method name, you must say which one you mean.',
    ],
    example: `type Logger struct{ prefix string }
func (l Logger) Log(s string) { fmt.Println(l.prefix, s) }

type Service struct {
	Logger // Service now has a Log method
}`,
  },
  {
    id: 'http',
    title: 'HTTP handlers and middleware',
    idea: 'In Go a web handler is anything with a `ServeHTTP(w, r)` method. A router picks the handler for each URL.',
    remember: [
      '`w` is where you write the response. `r` is the request. Set headers and the status code before you write the body.',
      'Read the body with a size limit: `http.MaxBytesReader`. Never trust the size a client sends.',
      'Middleware is a function that takes a handler and returns a handler. It wraps logging, authentication, limits and so on.',
      'Always return after writing an error response, or the handler keeps going.',
      'A server needs timeouts (`ReadHeaderTimeout` and others). The defaults wait for ever.',
    ],
    example: `func health(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	w.Write([]byte(\`{"status":"ok"}\`))
}`,
  },
  {
    id: 'json',
    title: 'JSON and struct tags',
    idea: 'The `encoding/json` package turns structs into JSON and back. Tags in backticks control the field names.',
    remember: [
      'Only fields that start with a capital letter are included. A lowercase field is silently skipped.',
      '`json:"price_cents"` sets the name. Add `,omitempty` to leave out empty values.',
      'Decode into a pointer: `json.NewDecoder(r.Body).Decode(&in)`.',
      'Use `DisallowUnknownFields` on input when you want to reject unexpected fields.',
      'Numbers in JSON that are decoded into `any` become `float64`. Use a struct with real types instead.',
    ],
    example: `type Product struct {
	ID    string \`json:"id"\`
	Price int64  \`json:"price_cents"\`
	note  string // lowercase: never in the JSON
}`,
  },
  {
    id: 'testing',
    title: 'Testing',
    idea: 'Tests are Go code in files that end with `_test.go`. The tool `go test` finds and runs them. No extra library is needed.',
    remember: [
      'A test is `func TestSomething(t *testing.T)`. Call `t.Fatal` to stop, `t.Error` to report and continue.',
      'Table-driven tests put cases in a slice and loop over them. This is the most common Go style.',
      '`t.Helper()` makes a failure point at the caller instead of the helper.',
      '`httptest` lets you test handlers without starting a real server.',
      'Run `go test -race ./...` to run everything with the data race detector.',
    ],
    example: `func TestAdd(t *testing.T) {
	cases := []struct{ a, b, want int }{{1, 2, 3}, {0, 0, 0}}
	for _, c := range cases {
		if got := Add(c.a, c.b); got != c.want {
			t.Errorf("Add(%d,%d) = %d, want %d", c.a, c.b, got, c.want)
		}
	}
}`,
  },
  {
    id: 'modules',
    title: 'Modules and the go command',
    idea: 'A module is a project with a `go.mod` file. It names the project and lists the libraries it needs, with exact versions.',
    remember: [
      '`go run .` builds and runs. `go build` makes a program file. `go test ./...` tests every package.',
      '`go mod tidy` adds missing libraries and removes unused ones. Run it after changing imports.',
      '`go vet` finds likely mistakes. `gofmt` formats the code. Run both before you commit.',
      'The `go.sum` file holds checksums. Commit it, so everyone gets the same code.',
      'A layout many teams use: `cmd/` for programs, `internal/` for private packages.',
    ],
    example: `go mod init market        # start a module called "market"
go get github.com/go-chi/chi/v5
go test -race ./...`,
  },
  {
    id: 'constants',
    title: 'Constants and iota',
    idea: 'A constant is a value fixed at compile time. `iota` numbers a group of constants for you.',
    remember: [
      'Go has no `enum` keyword. A named type plus constants is the usual replacement.',
      '`iota` starts at 0 in each `const` group and goes up by one each line.',
      'A typed constant (`const Admin Role = "admin"`) stops you mixing it up with a random string.',
    ],
    example: `type Role string

const (
	Buyer  Role = "buyer"
	Seller Role = "seller"
	Admin  Role = "admin"
)`,
  },
  {
    id: 'strings',
    title: 'Strings, bytes and runes',
    idea: 'A Go string is a read-only list of bytes, usually UTF-8 text. A `rune` is one character (a Unicode code point).',
    remember: [
      '`len(s)` counts bytes, not characters. An accented letter or an emoji uses several bytes.',
      '`for _, r := range s` gives you runes, one character at a time.',
      'Strings cannot be changed. Building one in a loop with `+` is slow; use `strings.Builder`.',
      'Compare secrets with `subtle.ConstantTimeCompare`, never with `==`, so timing reveals nothing.',
    ],
    example: `s := "héllo"
fmt.Println(len(s))          // 6 bytes
fmt.Println(len([]rune(s)))  // 5 characters`,
  },
  {
    id: 'time',
    title: 'Time and durations',
    idea: 'The `time` package has `time.Time` for a moment and `time.Duration` for a length of time.',
    remember: [
      'Write durations with units: `2 * time.Second`. A bare number means nanoseconds.',
      'Store times in UTC and convert only when you show them.',
      'To measure how long something took, use `time.Since(start)`.',
      'Format with the odd reference date `2006-01-02 15:04:05`. That is how Go spells a layout.',
    ],
    example: `start := time.Now()
doWork()
fmt.Println(time.Since(start))
timeout := 5 * time.Second`,
  },
  {
    id: 'config',
    title: 'Reading configuration from the environment',
    idea: 'A program should not have passwords or addresses written into its code. It reads them from environment variables at start-up.',
    remember: [
      '`os.Getenv("X")` returns an empty string when X is not set, so check for that.',
      'Read all configuration once at start-up, validate it, and fail fast with a clear message.',
      'Never log a secret. Never put one in the Git repository.',
      'This follows the "twelve-factor" rule: the same build runs everywhere, and only the environment differs.',
    ],
    example: `addr := os.Getenv("ADDR")
if addr == "" {
	addr = ":8080" // a safe default
}`,
  },
];
