import { createFileRoute, redirect } from "@tanstack/react-router";

import { TV_APP_URL } from "@/features/tv/app-link";

// /tv: short address for installing BYOB TV with the TV's Downloader app.
export const Route = createFileRoute("/tv")({
  beforeLoad: () => {
    throw redirect({ href: TV_APP_URL });
  },
  component: () => (
    <p className="p-8 text-sm">
      <a className="underline" href={TV_APP_URL}>
        Download BYOB TV
      </a>
    </p>
  ),
});
