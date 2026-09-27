import { createFileRoute, Link } from "@tanstack/react-router";
import { Receipt } from "lucide-react";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms & Conditions | BYOB" },
      { name: "description", content: "Read the terms and conditions for using BYOB billing and session management." },
      { property: "og:title", content: "Terms & Conditions | BYOB" },
      { property: "og:description", content: "Read the terms and conditions for using BYOB billing and session management." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TermsPage,
});

const LAST_UPDATED = "September 9, 2026";

function TermsPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-2xl px-6 py-12">
        <Link to="/" className="inline-flex items-center gap-2 text-sm font-medium">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary/10">
            <Receipt className="h-4 w-4 text-primary" />
          </span>
          BYOB
        </Link>

        <h1 className="mt-8 text-2xl font-semibold tracking-tight">Terms &amp; Conditions</h1>
        <p className="mt-1 text-sm text-muted-foreground">Last updated: {LAST_UPDATED}</p>

        <div className="mt-8 space-y-6 text-sm leading-relaxed text-muted-foreground [&_h2]:mb-2 [&_h2]:mt-6 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-foreground [&_p]:mt-2">
          <p>
            These Terms &amp; Conditions ("Terms") govern access to and use of BYOB ("Build Your Own
            Billing", "BYOB", "we", "us"), a session and billing management platform for gaming
            cafes, salons, repair shops, and similar service businesses ("Service"). By creating an
            account, you agree to these Terms on behalf of yourself and the business you represent.
          </p>

          <section>
            <h2>1. Accounts</h2>
            <p>
              You're responsible for the accuracy of the information you provide when creating an
              account, and for maintaining the confidentiality of your login credentials and any
              staff PINs issued under your account. You're responsible for all activity that occurs
              under your account, including actions taken by staff you've granted access to.
            </p>
          </section>

          <section>
            <h2>2. Use of the Service</h2>
            <p>
              You agree to use the Service only for lawful business purposes and in accordance with
              these Terms. You won't attempt to interfere with the Service's operation, access data
              belonging to another business using the Service, or use the Service to store or
              transmit unlawful content.
            </p>
          </section>

          <section>
            <h2>3. Your Data</h2>
            <p>
              You retain ownership of the data you enter into BYOB, including customer records,
              session history, and billing information. We process this data to provide the Service
              to you. You're responsible for the accuracy of the data you enter and for complying
              with applicable law when collecting your own customers' information through the
              Service.
            </p>
          </section>

          <section>
            <h2>4. Billing &amp; Payments</h2>
            <p>
              Where the Service includes paid plans, fees and billing terms will be presented to you
              at the time of purchase or upgrade. Amounts charged to your customers through the
              Service are your responsibility to collect, remit, and account for correctly — BYOB is
              a billing management tool, not a party to transactions between you and your customers.
            </p>
          </section>

          <section>
            <h2>5. Availability &amp; Changes</h2>
            <p>
              We aim to keep the Service available and reliable, but we don't guarantee
              uninterrupted access. We may update, modify, or discontinue features of the Service
              from time to time, and may update these Terms — material changes will be communicated
              to you, and continued use of the Service after a change constitutes acceptance of the
              updated Terms.
            </p>
          </section>

          <section>
            <h2>6. Limitation of Liability</h2>
            <p>
              The Service is provided "as is." To the maximum extent permitted by law, BYOB is not
              liable for indirect, incidental, or consequential damages arising from your use of the
              Service, including lost revenue or data, except where such liability cannot be
              excluded by law.
            </p>
          </section>

          <section>
            <h2>7. Termination</h2>
            <p>
              You may stop using the Service and close your account at any time. We may suspend or
              terminate accounts that violate these Terms or applicable law.
            </p>
          </section>

          <section>
            <h2>8. Contact</h2>
            <p>
              Questions about these Terms can be directed to the contact details listed at{" "}
              <a
                href="https://getbyob.com"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-foreground hover:underline"
              >
                getbyob.com
              </a>
              .
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
