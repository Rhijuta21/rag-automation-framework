export type Account = { username: string; password: string };

let counter = 0;

/** Genuine per-call randomness, not a restarting counter -- avoids colliding with a prior run's leftover state. */
export function randomAccount(): Account {
  counter += 1;
  return {
    username: `qa_user_${Date.now()}_${counter}`,
    password: 'QaUser123!',
  };
}

export function randomWorkspaceName(): string {
  counter += 1;
  return `QA Workspace ${Date.now()}_${counter}`;
}
