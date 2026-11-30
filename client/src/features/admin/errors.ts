// Our API reports a date conflict as HTTP 409 with { error: { code: 'CONFLICT' } }.
export function isConflictError(err: unknown): boolean {
  const res = (
    err as {
      response?: { status?: number; data?: { error?: { code?: string } } };
    }
  )?.response;
  return res?.status === 409 || res?.data?.error?.code === 'CONFLICT';
}

// Shape of our API errors: { error: { code, message, details: zod.flatten() } }.
export function apiError(err: unknown): {
  code?: string;
  fieldErrors: Record<string, string[]>;
} {
  const e = (
    err as {
      response?: {
        data?: {
          error?: {
            code?: string;
            details?: { fieldErrors?: Record<string, string[]> };
          };
        };
      };
    }
  )?.response?.data?.error;
  return { code: e?.code, fieldErrors: e?.details?.fieldErrors ?? {} };
}
