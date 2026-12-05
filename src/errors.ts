// A refusal is a typed result: why the command did not run, and what to run instead.
export class Refusal extends Error {
  constructor(
    public reason: string,
    public hint?: string,
  ) {
    super(reason);
  }
}

export function refuse(reason: string, hint?: string): never {
  throw new Refusal(reason, hint);
}
