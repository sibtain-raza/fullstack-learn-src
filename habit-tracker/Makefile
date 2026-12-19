.PHONY: build web test dev e2e clean

export GOTOOLCHAIN := local

build: web
	go build -o bin/habit-tracker ./cmd/server

web: web/node_modules
	cd web && npm run build && touch dist/.keep

web/node_modules: web/package.json
	cd web && npm install
	touch web/node_modules

test: web/node_modules
	go vet ./...
	go test ./...
	cd web && npm test

# Go API on :8080 and Vite on :5173 (open http://localhost:5173). Ctrl-C stops both.
dev: web/node_modules
	@test -n "$$HABIT_PASSWORD" || (echo "set HABIT_PASSWORD and HABIT_SECRET first" && exit 1)
	trap 'kill 0' EXIT; go run ./cmd/server -db dev.db & (cd web && npm run dev)

# Builds the phone app and drives it in Chromium (no server needed: data lives in the browser).
e2e: web
	node e2e/smoke.mjs

clean:
	rm -rf bin web/dist/assets web/dist/index.html
