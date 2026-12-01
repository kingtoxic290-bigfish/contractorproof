let sessionToken: string | null = null;

export function readSessionToken(): string | null {
  return sessionToken;
}

export function writeSessionToken(token: string): void {
  sessionToken = token;
}

export function clearSessionToken(): void {
  sessionToken = null;
}

export function hasSessionToken(): boolean {
  return Boolean(sessionToken);
}
