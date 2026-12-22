import { apiFetch } from '../api/client';
import { ApiError } from '../api/errors';

// The browser never calculates anything. It only posts inputs and renders the
// numbers returned by the server. Inputs are sent in SI units and the server
// owns the calculation. Field names are the names of the tool operations in
// `sozlesme/openapi/openapi.json` (`tool_*`); `api.test.ts` checks them.

/** A tool answer: numbers, flags, text, `null` or a list of warnings. */
export type ToolResult = Record<string, unknown>;

/** The body of a tool call. */
export type ToolBody = Record<string, number | string | boolean>;

/** The path segment of each tool operation (`/v1/workspaces/{ws}/tools/<endpoint>`). */
export type ToolEndpoint =
  | 'refractometer-unfermented'
  | 'refractometer-fermenting'
  | 'hydrometer-correct'
  | 'alcohol'
  | 'carbonation'
  | 'keg-priming'
  | 'dilution'
  | 'strike-temp'
  | 'infusion-temp'
  | 'infusion-amount'
  | 'gravity-convert';

export type FieldErrors = Record<string, string>;

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/** Posts one tool body to the server and returns the server answer. */
export function runTool(
  workspaceId: string,
  endpoint: ToolEndpoint,
  body: ToolBody,
): Promise<ToolResult> {
  return apiFetch<ToolResult>(
    `/v1/workspaces/${encodeURIComponent(workspaceId)}/tools/${endpoint}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    },
  );
}

/** Last segment of a JSON Pointer (`/brix` gives `brix`). */
function lastSegment(pointer: string): string {
  const parts = pointer.split('/');
  return parts[parts.length - 1] ?? '';
}

/**
 * Field-level problems of a problem+json response, keyed by field name.
 * The server sends `errors` as `FieldIssue[]` with a JSON Pointer and a code;
 * the browser shows the message that the caller gives for a field problem.
 */
export function extractFieldErrors(error: unknown, message: string): FieldErrors {
  const result: FieldErrors = {};

  if (!(error instanceof ApiError)) {
    return result;
  }

  for (const issue of error.errors) {
    const field = lastSegment(issue.field);
    if (field !== '') {
      result[field] = message;
    }
  }

  return result;
}
