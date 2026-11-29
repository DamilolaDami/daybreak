import type { AppError, ErrorCode } from '@daybreak/contracts';

/** Thrown inside the app; converted to a plain `AppError` at every boundary. */
export class AppFailure extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly retryable = false,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppFailure';
  }
}

export const appError = (code: ErrorCode, message: string, retryable = false) =>
  new AppFailure(code, message, retryable);

/** Never leak raw errors or stacks: unknown errors become a generic UNKNOWN. */
export function toAppError(err: unknown): AppError {
  if (err instanceof AppFailure) {
    return { code: err.code, message: err.message, retryable: err.retryable };
  }
  return { code: 'UNKNOWN', message: 'Something went wrong. Details are in the log.' };
}
