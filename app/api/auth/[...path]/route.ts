import { auth } from "@/lib/auth/server";
import { invalidatePortalReads } from "@/lib/cache/portal-reads";

const handlers = auth.handler();

/**
 * Sign-in and password reset go only through the Portal's Server Actions, which apply
 * the attempt limit (ticket #372). Posting them here would reach Neon Auth directly and
 * skip it. The server SDK calls Neon's own URL, never this route, so nothing in the
 * Portal uses these paths.
 */
function isBlocked(path: string): boolean {
  // Every sign-in method and every reset variant (email, username, OTP, magic link), not only the ones in use today.
  return path.startsWith("sign-in/") || path.startsWith("forget-password") || /reset-password|password-reset/.test(path);
}

export const GET = handlers.GET;

export async function POST(request: Request, context: RouteContext<"/api/auth/[...path]">) {
  const { path } = await context.params;
  const requested = path.join("/").toLowerCase().replace(/\/+$/, "");
  if (isBlocked(requested)) {
    return new Response(null, { status: 404 });
  }

  try {
    return await handlers.POST(request, context);
  } finally {
    invalidatePortalReads();
  }
}
