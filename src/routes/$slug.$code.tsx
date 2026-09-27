import { createFileRoute, notFound } from "@tanstack/react-router";

import { BookingPage } from "@/features/public-booking/booking-page";
import { parseBookingCode } from "@/features/public-booking/slots";

/**
 * Public booking page: /<venue-slug>/book<CODE>  (e.g. /wagmigaminglounge/book233A).
 * No login. Anything that isn't `book` + 4 letters/digits is a normal 404, so
 * this catch-all can never shadow another two-segment page.
 */
export const Route = createFileRoute("/$slug/$code")({
  beforeLoad: ({ params }) => {
    if (!parseBookingCode(params.code)) throw notFound();
  },
  head: () => ({
    meta: [
      { title: "Book a session" },
      { name: "description", content: "Book a session at a BYOB-powered venue." },
      { property: "og:title", content: "Book a session | BYOB" },
      { property: "og:description", content: "Book a session at a BYOB-powered venue." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: PublicBookingRoute,
});

function PublicBookingRoute() {
  const { slug, code } = Route.useParams();
  return <BookingPage slug={slug.toLowerCase()} code={parseBookingCode(code)!} />;
}
