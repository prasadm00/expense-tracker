import crypto from 'node:crypto';
export const newCode = () => `INV-${crypto.randomBytes(18).toString('base64url')}`; // 144 bits of randomness
export const hashCode = (code) => crypto.createHash('sha256').update(String(code).trim()).digest('hex');
// Returns a user-facing reason a code cannot be used, or null if it can.
export function inviteProblem(invite, now = new Date()) {
  if (!invite) return 'Invalid invitation code';
  if (invite.revokedAt) return 'This invitation code has been revoked';
  if (invite.expiresAt <= now) return 'This invitation code has expired';
  if (invite.uses >= invite.maxUses) return 'This invitation code has already been used';
  return null;
}
