/** Base class for every error the world data layer raises on purpose. */
export class WorldError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorldError';
  }
}

/** A record the caller asked for does not exist. */
export class NotFoundError extends WorldError {
  constructor(what: string) {
    super(`${what} not found`);
    this.name = 'NotFoundError';
  }
}

/** A record would collide with one that already exists, such as a duplicate employee slug. */
export class ConflictError extends WorldError {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

/** The requested status change is not one a task is allowed to make. */
export class InvalidTransitionError extends WorldError {
  constructor(from: string, to: string) {
    super(`task cannot move from "${from}" to "${to}"`);
    this.name = 'InvalidTransitionError';
  }
}
