export class InvalidShape extends Error {}

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new InvalidShape();
  return value as Record<string, unknown>;
}

type JsonSchema = Record<string, unknown>;

export interface Contract<T> {
  json: JsonSchema;
  optional?: true;
  parse(value: unknown): T;
}

export function text(maximum = 600, minimum = 1): Contract<string> {
  return {
    json: { type: "string" },
    parse(value) {
      if (typeof value !== "string") throw new InvalidShape();
      const trimmed = value.trim();
      if (trimmed.length < minimum || trimmed.length > maximum) throw new InvalidShape();
      return trimmed;
    },
  };
}

export function choice<const T extends readonly string[]>(...values: T): Contract<T[number]> {
  return {
    json: { type: "string", enum: values },
    parse(value) {
      if (typeof value !== "string" || !values.includes(value)) throw new InvalidShape();
      return value;
    },
  };
}

export const flag: Contract<boolean> = {
  json: { type: "boolean" },
  parse(value) {
    if (typeof value !== "boolean") throw new InvalidShape();
    return value;
  },
};

export const money: Contract<number> = {
  json: { type: "number" },
  parse(value) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1e12) throw new InvalidShape();
    return value;
  },
};

export function maybe<T>(contract: Contract<T>): Contract<T | null> {
  return {
    json: { anyOf: [contract.json, { type: "null" }] },
    parse: (value) => value === null ? null : contract.parse(value),
  };
}

export function optional<T>(contract: Contract<T>): Contract<T | undefined> {
  return {
    json: contract.json,
    optional: true,
    parse: (value) => value === undefined ? undefined : contract.parse(value),
  };
}

export function list<T>(contract: Contract<T>, maximum: number, minimum = 0): Contract<T[]> {
  return {
    json: { type: "array", items: contract.json },
    parse(value) {
      if (!Array.isArray(value) || value.length > maximum || value.length < minimum) throw new InvalidShape();
      return value.map((item) => contract.parse(item));
    },
  };
}

type Parsed<T> = { [K in keyof T]: T[K] extends Contract<infer Value> ? Value : never };

export function object<T extends Record<string, Contract<unknown>>>(fields: T): Contract<Parsed<T>> {
  const entries = Object.entries(fields);
  return {
    json: {
      type: "object",
      properties: Object.fromEntries(entries.map(([key, contract]) => [key, contract.json])),
      required: entries.filter(([, contract]) => !contract.optional).map(([key]) => key),
      additionalProperties: false,
    },
    parse(value) {
      const input = record(value);
      return Object.fromEntries(entries.map(([key, contract]) => [key, contract.parse(input[key])])) as Parsed<T>;
    },
  };
}
