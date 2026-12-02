export type ErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "STALE"
  | "TOO_LARGE"
  | "UNSUPPORTED_MEDIA"
  | "VALIDATION"
  | "SIGNATURE_INVALID"
  | "CHALLENGE_INVALID"
  | "RECIPIENT_INVALID"
  | "CHAIN_UNAVAILABLE"
  | "RATE_LIMITED"
  | "INTERNAL";

const STATUS: Record<ErrorCode, number> = {
  BAD_REQUEST: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  STALE: 409,
  TOO_LARGE: 413,
  UNSUPPORTED_MEDIA: 415,
  VALIDATION: 422,
  SIGNATURE_INVALID: 422,
  CHALLENGE_INVALID: 422,
  RECIPIENT_INVALID: 422,
  CHAIN_UNAVAILABLE: 503,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

export class ApiError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly retryable = false,
    readonly fieldErrors?: { path: string; message: string }[],
  ) {
    super(message);
    this.name = "ApiError";
    this.status = STATUS[code];
  }
}

/** Absent and inaccessible look the same, so IDs cannot be probed. */
export const notFound = () => new ApiError("NOT_FOUND", "We could not find that item or you do not have access.");
export const forbidden = (message = "You do not have permission for this action.") => new ApiError("FORBIDDEN", message);
export const conflict = (message: string) => new ApiError("CONFLICT", message);
