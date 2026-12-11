import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(req: NextRequest) {
  const sessionCookie = req.cookies.get('stockman_session')?.value;

  // Block unauthenticated requests before hitting protected routes
  if (!sessionCookie) {
    return NextResponse.redirect(new URL('/login', req.url));
  }

  // Note: Admin-only role checks (/settings, /staff) are enforced in
  // Server Components and Server Actions via getCurrentUser() against PostgreSQL,
  // since Edge Middleware cannot run the Node pg driver directly.
  return NextResponse.next();
}

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/billing/:path*',
    '/products/:path*',
    '/settings/:path*',
    '/staff/:path*',
    '/print/:path*',
  ],
};