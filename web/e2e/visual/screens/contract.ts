import { readFileSync } from 'node:fs';

// Checks a mock answer against the response schema of `sozlesme/openapi/openapi.json`, so that
// the report does not measure a screen with data that the server cannot send.

type Schema = {
  $ref?: string;
  type?: string | string[];
  enum?: unknown[];
  required?: string[];
  properties?: Record<string, Schema>;
  additionalProperties?: boolean | Schema;
  items?: Schema;
  allOf?: Schema[];
  oneOf?: Schema[];
  anyOf?: Schema[];
  nullable?: boolean;
};

type Operation = {
  responses: Record<string, { content?: Record<string, { schema?: Schema }> }>;
};

const contract = JSON.parse(
  readFileSync(new URL('../../../../sozlesme/openapi/openapi.json', import.meta.url), 'utf8'),
) as {
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
};

function resolve(schema: Schema): Schema {
  if (!schema.$ref) return schema;
  return resolve(contract.components.schemas[schema.$ref.split('/').pop() ?? ''] ?? {});
}

/** `allOf` parts as one object schema. */
function flatten(schema: Schema): Schema {
  const base = resolve(schema);
  if (!base.allOf) return base;
  const merged: Schema = { type: 'object', required: [], properties: {} };
  for (const part of [...base.allOf.map(flatten), { ...base, allOf: undefined }]) {
    merged.required?.push(...(part.required ?? []));
    Object.assign(merged.properties as object, part.properties ?? {});
  }
  return merged;
}

function typeOf(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function check(input: Schema, value: unknown, at: string): string[] {
  const schema = flatten(input);
  const options = schema.oneOf ?? schema.anyOf;
  if (options) {
    const results = options.map((option) => check(option, value, at));
    return results.some((found) => found.length === 0) ? [] : (results[0] ?? []);
  }
  const actual = typeOf(value);
  const types = ([] as string[]).concat(schema.type ?? []);
  if (actual === 'null') {
    return schema.nullable || types.includes('null') || types.length === 0 ? [] : [`${at} is null`];
  }
  const accepted = types.map((type) => (type === 'integer' ? 'number' : type));
  if (accepted.length > 0 && !accepted.includes(actual)) return [`${at} is ${actual}`];
  if (schema.enum && !schema.enum.includes(value)) return [`${at} is not in the enum`];
  if (actual === 'array') {
    return (value as unknown[]).flatMap((item, index) =>
      check(schema.items ?? {}, item, `${at}[${index}]`),
    );
  }
  if (actual !== 'object' || !schema.properties) return [];
  const record = value as Record<string, unknown>;
  const properties = schema.properties;
  const missing = (schema.required ?? [])
    .filter((key) => !(key in record))
    .map((key) => `${at}.${key} is missing`);
  return missing.concat(
    Object.entries(record).flatMap(([key, item]) => {
      const property = properties[key];
      if (property) return check(property, item, `${at}.${key}`);
      return schema.additionalProperties ? [] : [`${at}.${key} is not in the contract`];
    }),
  );
}

const operations = Object.entries(contract.paths).map(([template, methods]) => ({
  pattern: new RegExp(`^${template.replace(/\{[^}]*\}/g, '[^/]+')}$`),
  fixed: template.split('/').filter((part) => !part.startsWith('{')).length,
  methods,
}));

/** Contract violations of a success answer. An operation outside the contract is a violation. */
export function contractViolations(method: string, path: string, body: unknown): string[] {
  const operation = operations
    .filter((candidate) => candidate.pattern.test(path) && candidate.methods[method.toLowerCase()])
    .sort((first, second) => second.fixed - first.fixed)[0]?.methods[method.toLowerCase()];
  if (!operation) return [`${method} ${path} is not in the contract`];
  const success = Object.entries(operation.responses).find(([code]) => code.startsWith('2'));
  const schema = success?.[1].content?.['application/json']?.schema;
  return schema ? check(schema, body, `${method} ${path}`) : [];
}
