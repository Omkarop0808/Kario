# InternRadar — Omkar's Personal Internship Copilot (PWA)

Obsidian dark-mode, Hopin-inspired mobile internship copilot built with **Next.js 15 App Router, Tailwind CSS v4, and Firecrawl**.

## Features Built
- **Interactive Swipeable Card Deck (Home):** Stacked cards peeking behind each other with touch/mouse drag physics (swipe right to queue in Applications, swipe left to skip, bookmark to save, undo anytime), atmospheric card headers, direct deep links (`Apply on their site`), and an inline `"Message InternRadar"` chat + `+` quick-action menu.
- **Applications Tab:** Live count badge, `Ready to send · In progress · Sent` tabs, and slide-up **Review Sheet** (`Email & Contacts`, `Auto-Fill Form` with review-before-submit checkpoint, and `Resume Fixes`).
- **Referrals Tab:** Founder & HR cold outreach queue with personalized emails and LinkedIn notes referencing `Finexa`, `Sahaya.AI`, and `FinSage`.
- **Profile Tab:** Atmospheric Omkar identity card, 2×2 stats bento grid, live `Light | Dark` Appearance switcher, and hard discovery filter toggles (`0 Exp`, `Part-Time Only`, `Hide Unpaid NGOs`, `Past-7d LinkedIn Hidden Posts`).
- **Live 3-Source Backend:** Firecrawl scraping for Internshala Part-Time (Mumbai + WFH), 5-query past-7-day LinkedIn hidden hiring posts (with redirect unwrapping), and Wellfound open-status verification.

## Run Locally
```bash
npm install
npm run build
npm run start
```
Open `http://localhost:3000`.
