import crypto from 'node:crypto';

/**
 * Zero-dependency RBAC (Role-Based Access Control) & API Key Auth for DjongJS.
 * Creates permission check helpers and middleware from a role-to-permissions map.
 */
export function createRbac(rolePermissions = {}) {
  /**
   * Returns true if the given role grants the requested permission (supports '*' and 'namespace.*' wildcards).
   */
  function can(role, permission) {
    const perms = rolePermissions[role];
    if (!Array.isArray(perms)) return false;
    if (perms.includes('*') || perms.includes(permission)) return true;
    // Support single-level namespace wildcards such as 'posts.*'.
    const [ns] = String(permission).split('.');
    return Boolean(ns && perms.includes(`${ns}.*`));
  }

  /**
   * Returns middleware that enforces ctx.user presence (401) and required permission (403).
   */
  function requirePermission(permission) {
    return async (ctx, next) => {
      if (!ctx.user) {
        ctx.json({ ok: false, error: 'Unauthorized' }, 401);
        return;
      }
      if (!can(ctx.user.role, permission)) {
        ctx.json({ ok: false, error: `Forbidden: missing "${permission}"` }, 403);
        return;
      }
      await next();
    };
  }

  return { can, requirePermission };
}

/**
 * Compares two strings in constant time when their byte lengths match to mitigate timing side channels.
 */
function safeCompare(a, b) {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  // timingSafeEqual throws on mismatched buffer lengths, so fail closed early.
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Middleware that authenticates requests against configured API keys via constant-time header comparison.
 */
export function apiKeyAuth(options = {}) {
  const keys = options.keys || [];
  // Normalize header name to lowercase to match Node's req.headers casing.
  const headerName = (options.header || 'x-api-key').toLowerCase();

  return async (ctx, next) => {
    const provided = ctx.req.headers?.[headerName];
    if (!provided || !keys.some((k) => safeCompare(provided, k))) {
      ctx.json({ ok: false, error: 'Invalid or missing API key' }, 401);
      return;
    }
    await next();
  };
}
