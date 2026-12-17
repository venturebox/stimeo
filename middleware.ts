import {
  convexAuthNextjsMiddleware,
  createRouteMatcher,
  nextjsMiddlewareRedirect,
} from "@convex-dev/auth/nextjs/server";

const isProtectedRoute = createRouteMatcher(["/admin(.*)"]);
const isLoginRoute = createRouteMatcher(["/login"]);
const isRootRoute = createRouteMatcher(["/"]);
const isAdminRootRoute = createRouteMatcher(["/admin"]);

const HOME_ROUTE = "/admin/szanse";

export default convexAuthNextjsMiddleware(async (request, { convexAuth }) => {
  const isAuthed = await convexAuth.isAuthenticated();

  if (isProtectedRoute(request) && !isAuthed) {
    return nextjsMiddlewareRedirect(request, "/login");
  }
  if (isLoginRoute(request) && isAuthed) {
    return nextjsMiddlewareRedirect(request, HOME_ROUTE);
  }
  if (isAdminRootRoute(request) && isAuthed) {
    return nextjsMiddlewareRedirect(request, HOME_ROUTE);
  }
  if (isRootRoute(request)) {
    if (!isAuthed) {
      return nextjsMiddlewareRedirect(request, "/login");
    } else {
      return nextjsMiddlewareRedirect(request, HOME_ROUTE);
    }
  }
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
