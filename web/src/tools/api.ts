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
      body: JSON.stringify(body),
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

export function extractFieldErrors(error: unknown): FieldErrors {
  const result: FieldErrors = {};

  if (!error || typeof error !== 'object') {
    return result;
  }

  const source = error as Record<string, unknown>;
  const candidates: unknown[] = [
    source,
    source.problem,
    source.body,
    source.details,
    source.data,
    source.errors,
  ];

  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'object') {
      continue;
    }

    const errors = (candidate as Record<string, unknown>).errors;
    if (!errors || typeof errors !== 'object') {
      continue;
    }

    for (const [field, value] of Object.entries(errors as Record<string, unknown>)) {
      if (typeof value === 'string') {
        result[field] = value;
      } else if (Array.isArray(value)) {
        const messages = value.filter((item): item is string => typeof item === 'string');
        if (messages.length > 0) {
          result[field] = messages.join(' ');
        }
      }
    }
  }

  return result;
}
