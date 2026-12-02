export type ActionErrorCode =
  | 'VALIDATION_ERROR'
  | 'RATE_LIMITED'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'INTERNAL_ERROR';

export type ActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      code: ActionErrorCode;
      message: string;
      field?: string;
      fieldErrors?: Record<string, string>;
    };

export function actionOk<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export function actionError<T = never>(
  code: ActionErrorCode,
  message: string,
  options?: {
    field?: string;
    fieldErrors?: Record<string, string>;
  },
): ActionResult<T> {
  return {
    ok: false,
    code,
    message,
    ...(options?.field ? { field: options.field } : {}),
    ...(options?.fieldErrors ? { fieldErrors: options.fieldErrors } : {}),
  };
}
