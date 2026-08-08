# GameDesk Hub

Build a gaming cafe station management dashboard called "GameDesk by WAGMI".

**Layout:** Top nav bar with logo text "GameDesk" on left, dark mode toggle + user avatar on right. Below that, a filter bar with pill buttons: "All", "PS5", "PC", "Racing Rig", "Available", "Occupied". Below that, a grid of station cards.

**Station cards:** Each card shows:
- Station name (e.g. "PS5-1", "PC-3", "RIG-1")
- Status badge: "Available" (green) or "Occupied" (amber)
- If occupied: customer name, elapsed time (counting up like "1h 23m"), and billing type label (e.g. "Regular 60")
- Device type icon or subtle color accent (blue for PS5, purple for PC, slate for Rig)

**Mock data — 12 stations:**
- PS5-1: Occupied, "Rahul M", 45m, Regular 60
- PS5-2: Available
- PS5-3: Occupied, "Priya S", 1h 12m, Regular 60
- PS5-4: Available
- PC-1: Occupied, "Arjun K", 23m, Regular 30
- PC-2: Available
- PC-3: Available
- PC-4: Occupied, "Sneha D", 2h 05m, Regular 60
- PC-5: Available
- PC-6: Available
- RIG-1: Occupied, "Vikram R", 38m, Rig Slot 60
- RIG-2: Available

**Interactions:**
- Filter pills actually filter the grid
- Clicking an Available card opens an empty placeholder modal titled "Start Session" with just a close button
- Clicking an Occupied card opens a placeholder modal titled "Session Details" with just a close button
- Elapsed time should tick up every second for occupied stations
- Cards should have a subtle hover effect

**Style:** Clean SaaS aesthetic. Use shadcn/ui components. Light mode default with dark mode toggle. Rounded cards with soft shadows. Inter font. Responsive grid — 4 columns on desktop, 2 on tablet, 1 on mobile. Color palette: neutral grays, with blue accent for PS5, purple for PC, slate/charcoal for Rig. No gamer aesthetic — think Linear or Vercel dashboard.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://desk-session-manager.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/92939dac-c291-4750-bd48-c339b159c9d5).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
