import { createHash } from 'node:crypto';

// Called only with the server SDK's authenticated principal, never tool arguments.
// The scope is a consistency check for a long-lived editor, not a credential.
export function principal(user?: {
  userId?: string;
  tenantId?: number;
  isSystemAccount?: boolean;
  userType?: string;
}) {
  if (
    !user ||
    user.isSystemAccount ||
    /^(anonymous|anon|guest|system)$/i.test(user.userType ?? '')
  )
    return null;
  const id = user.userId;
  if (typeof id !== 'string' || !/^[1-9][0-9]{0,39}$/.test(id)) return null;
  const tenant = user.tenantId;
  if (tenant != null && !/^[0-9]{1,40}$/.test(String(tenant))) return null;
  // Keep the Miaoda user ID as a string. Tenant IDs alone never identify people.
  const scope = createHash('sha256')
    .update(JSON.stringify(['commerce-desk-v1', String(tenant ?? ''), id]))
    .digest('base64url');
  return { id, scope };
}
