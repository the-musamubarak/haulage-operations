/** Takes the place of `server/auth.ts` in the browser demo, which has no passwords. */
import { RuleError } from '../../server/errors'
export const endSessions = (_userId: string) => {}
export const createLink = async (_userId: string, _actor: string): Promise<{ token: string; expires: number }> => { throw new RuleError('The demo has no passwords.', 403) }
