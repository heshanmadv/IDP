/** Everything that is wrong, so that people can fix it in one go. */
export class IdpError extends Error {
  constructor(readonly problems: string[]) {
    super(problems.join('\n'));
    this.name = 'IdpError';
  }
}

export function throwIfAny(problems: string[]) {
  if (problems.length) throw new IdpError(problems);
}
