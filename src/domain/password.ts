export const MIN_PASSWORD = 12
/** Length matters most. Beyond that, refuse what an attacker would try first. */
export function passwordProblem(pw: string, who: { name: string; email: string }): string {
  if (pw.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters. A few unrelated words work well.`
  if (pw.length > 200) return 'Use 200 characters or fewer.'
  const p = pw.toLowerCase(); if (new Set(p).size < 6) return 'Use more different characters.'
  if (/^(?:password|passw0rd|welcome|qwerty|admin|letmein|123456|abc123|nigeria)[\d\W_]*(?:password|admin|123\d*)?[\d\W_]*$/.test(p) || '12345678901234567890'.includes(p) || 'qwertyuiopasdfghjklzxcvbnm'.includes(p)) return 'That password is too easy to guess.'
  if ([...who.name.toLowerCase().split(/\s+/), who.email.toLowerCase().split('@')[0]].some(w => w.length >= 4 && p.includes(w))) return 'Leave your name and email out of it.'
  return ''
}
