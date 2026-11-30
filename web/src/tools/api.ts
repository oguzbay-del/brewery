import { apiFetch } from '../api/client';
import { ApiError } from '../api/errors';

// The browser never calculates anything. It only posts inputs and renders the
// numbers returned by the server. Display unit conversion is out of scope for
// this task: inputs are sent in SI units and the server owns calculation.

export type ToolResult = Record<string, number | string>;

export type RefractometerUnfermentedRequest = {
  brix: number;
};

export type RefractometerFermentingRequest = {
  brix: number;
  original_gravity: number;
};

export type CarbonationRequest = {
  temperature_c: number;
  pressure_kpa: number;
};

export type DilutionRequest = {
  current_gravity: number;
  current_volume_l: number;
  target_gravity: number;
};

export type GravityConvertRequest = {
  value: number;
  from: string;
  to: string;
};

export type HydrometerCorrectRequest = {
  reading: number;
  temperature_c: number;
  calibration_temperature_c: number;
};

export type AlcoholRequest = {
  original_gravity: number;
  final_gravity: number;
};

export type FieldErrors = Record<string, string>;

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

async function postTool(workspaceId: string, endpoint: string, body: unknown): Promise<ToolResult> {
  return apiFetch<ToolResult>(
    `/v1/workspaces/${encodeURIComponent(workspaceId)}/tools/${endpoint}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    },
  );
}

export function refractometerUnfermented(
  workspaceId: string,
  body: RefractometerUnfermentedRequest,
): Promise<ToolResult> {
  return postTool(workspaceId, 'refractometer-unfermented', body);
}

export function refractometerFermenting(
  workspaceId: string,
  body: RefractometerFermentingRequest,
): Promise<ToolResult> {
  return postTool(workspaceId, 'refractometer-fermenting', body);
}

export function carbonation(workspaceId: string, body: CarbonationRequest): Promise<ToolResult> {
  return postTool(workspaceId, 'carbonation', body);
}

export function dilution(workspaceId: string, body: DilutionRequest): Promise<ToolResult> {
  return postTool(workspaceId, 'dilution', body);
}

export function gravityConvert(
  workspaceId: string,
  body: GravityConvertRequest,
): Promise<ToolResult> {
  return postTool(workspaceId, 'gravity-convert', body);
}

export function hydrometerCorrect(
  workspaceId: string,
  body: HydrometerCorrectRequest,
): Promise<ToolResult> {
  return postTool(workspaceId, 'hydrometer-correct', body);
}

export function alcohol(workspaceId: string, body: AlcoholRequest): Promise<ToolResult> {
  return postTool(workspaceId, 'alcohol', body);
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
