import { createSessionHandler, defaultDeps } from './_lib/handlers.js';

// Sign in (POST), check the session (GET) and sign out (DELETE).
export default createSessionHandler(defaultDeps());
