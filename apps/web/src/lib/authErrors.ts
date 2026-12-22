/** Plain words for password reset failures. Server text is never shown. */
interface ErrorShape {
  name?: string;
  message?: string;
  status?: number;
  code?: string;
  reasons?: string[];
}

export const LINK_EXPIRED = 'That link has expired or was already used. Send a new one.';
/** A failed sign-up confirmation leaves the same address as a failed reset link. */
export const LINK_UNUSABLE =
  "That link has expired or was already used. If you're resetting your password, send a new link below.";
export const LINK_OFFLINE =
  "Couldn't reach Strato to open that link. Check your connection, then send a new one.";

const shape = (error: unknown): ErrorShape =>
  typeof error === 'object' && error !== null ? (error as ErrorShape) : {};

export function isNetworkError(error: unknown): boolean {
  const { name, status } = shape(error);
  // auth-js also calls a 5xx "retryable"; only a request with no response is a connection problem.
  return name === 'TypeError' || (name === 'AuthRetryableFetchError' && !status);
}

export function resetRequestError(error: unknown): string {
  const { status, code, message = '' } = shape(error);
  // One email a minute per address: "you can only request this after 42 seconds".
  if (/after \d+ seconds?/i.test(message)) return 'Wait a minute, then send it again.';
  if (status === 429 || code === 'over_email_send_rate_limit') {
    return 'Too many reset emails right now. Try again in an hour.';
  }
  if (isNetworkError(error)) return "Couldn't reach Strato. Check your connection and try again.";
  return "Couldn't send the email. Try again later.";
}

export type SavePasswordError =
  | { kind: 'expired' }
  | { kind: 'field'; message: string }
  | { kind: 'form'; message: string };

const SESSION_GONE = [
  'session_not_found',
  'session_expired',
  'refresh_token_not_found',
  'refresh_token_already_used',
  'user_not_found',
  'bad_jwt',
  'reauthentication_needed',
];

function weakPasswordMessage({ reasons = [], message = '' }: ErrorShape): string {
  const needs: string[] = [];
  if (reasons.includes('length')) {
    const minimum = /at least (\d+) characters/i.exec(message)?.[1];
    needs.push(minimum ? `Use at least ${minimum} characters.` : 'Use a longer password.');
  }
  if (reasons.includes('characters')) needs.push('Mix upper and lower case letters, numbers and symbols.');
  if (reasons.includes('pwned')) needs.push('This password has appeared in a data leak, so choose a different one.');
  return needs.join(' ') || 'That password is too easy to guess. Use a longer one.';
}

export function savePasswordError(error: unknown): SavePasswordError {
  const details = shape(error);
  const { name, status, code = '' } = details;
  if (code === 'same_password') {
    return { kind: 'field', message: "That's already your password. Choose a different one, or keep it." };
  }
  if (code === 'weak_password') return { kind: 'field', message: weakPasswordMessage(details) };
  if (name === 'AuthSessionMissingError' || status === 401 || SESSION_GONE.includes(code)) {
    return { kind: 'expired' };
  }
  if (isNetworkError(error)) {
    return { kind: 'form', message: "Couldn't reach Strato. Check your connection and try again." };
  }
  return { kind: 'form', message: "Couldn't save the password. Try again." };
}
