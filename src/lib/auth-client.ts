import { createAuthClient } from 'better-auth/react';

/** Browser client: same-origin `/api/auth`, no environment variable required. */
export const authClient = createAuthClient();
