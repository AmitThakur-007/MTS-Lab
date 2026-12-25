export interface LoadErrorState {
  message: string;
  forbidden?: boolean;
}

export function isSessionExpiredError(err: any): boolean {
  return Boolean(err?.isSessionExpired || err?.status === 401);
}

export function isForbiddenError(err: any): boolean {
  if (!err) return false;
  if (err.status === 403) return true;
  const code = String(err.code || '').toUpperCase();
  if (code === 'FORBIDDEN' || code === 'ACCESS_DENIED') return true;
  return false;
}

export function toLoadErrorState(err: any): LoadErrorState {
  if (isForbiddenError(err)) {
    return {
      message: "You don't have permission to view this.",
      forbidden: true,
    };
  }
  return {
    message: 'Please try again.',
    forbidden: false,
  };
}
