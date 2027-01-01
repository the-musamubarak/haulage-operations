/** A problem the person can fix. Its message is shown to them. Any other error is logged and kept from the browser. */
export class RuleError extends Error { constructor(message: string, readonly status = 400, readonly fields?: Record<string, string>) { super(message) } }
