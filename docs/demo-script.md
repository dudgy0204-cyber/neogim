# Neogim — demo video script (planned cut 2:52, hard limit 3:00)

**Rules this script is written around**

- Total runtime **under 3:00** (this cut is planned at **2:52** — the shot timings below add up to 2:52).
- The **competition is named verbally** at 0:00 and again in the closing segment (2:40–2:52).
- The YouTube description **starts with `#AWSAmplifyCompetition` on its first line**.
- **No music** (voice-over only, recorded by the author or macOS built-in TTS). **No third-party logos,
  trademarks, or copyrighted screenshots** — record only Neogim and a plain terminal.
- 1080p screen recording, English voice-over, burned-in English captions. Intercut desktop (1440 px) and
  mobile (390 px) of the same app.
- Do not show e-mail addresses, real names, or real company data. The demo uses the fictional
  "Northlight Resort & Convention" sandbox.

**Recording source**: the deployed production URL (same UI as the local Sandbox demo). Before recording:
`Reset demo data` from the dashboard so the counters start at 2 open / 6 critical pending / 15 signed /
3 receipts. Close every other tab. Hide the bookmarks bar. Set the browser zoom to 100 %.

---

## Shot-by-shot script

| Time | Picture (what is on screen) | Voice-over (English) |
|---|---|---|
| **0:00–0:12** | Title card on paper background: **Neogim (넘김)** / *A handover is not a message. It's a receipt.* Cut to the dashboard hero. | "This is my entry for the **AWS Amplify Your Ideas Competition**. It's called Neogim — Korean for handing something over." |
| **0:12–0:34** | Dashboard, slow scroll past the four stat cards to "Needs acknowledgment". Cursor hovers the amber "Close blocked" note on a card. | "I used to work security and guest-services shifts at a 24-hour resort. Every handover lived in a chat message or a paper log. And after every incident, the answer was always the same: 'Nobody told me.' So I built Neogim. A handover is not a message — it's a receipt." |
| **0:34–0:52** | Click **New handover**. Fill the shift details. Click the quick-add templates *CCTV outage* and *Lost & found sealed*; flip the **Critical — requires a signature** switch on one item. Cut back to the dashboard. | "The outgoing shift writes a checklist in four categories: security, facility, guest, and handover. Anything that must not slip through is marked **critical**. The incoming shift has to sign it before the shift can close." |
| **0:52–1:14** | Open the first card (**Night A → Day B**). Banner: **“Close blocked · 4 critical items need a signature.”** Click the locked **Close blocked · 4 critical pending** button — it shakes, a warning toast appears, and the page stays on the handover. | "Here is the guard. Four critical items are still unsigned. I can click Close as much as I want — it refuses. A shift cannot close while a critical item is unsigned. That rule is code, not an AI's opinion, and the database enforces it again with its own trigger." |
| **1:14–1:44** | Scroll the checklist (Security, Facility, Guest, Handover groups). Click **Acknowledge & sign** on the four critical items one by one. Each card flips to *Signed by S. Han · timestamp · sig 3f9a…*. Progress runs to **4 / 4**. The banner turns green: **“All critical items acknowledged — ready to close.”** | "Now I'm the incoming shift lead, S. Han. I sign each critical item: the CCTV outage, the sealed lost-and-found wallet, restricted access for a VIP arrival, and a fire-panel fault. Each signature records my name, the time, and a SHA-256 hash of the item. Four out of four. The banner turns green and closing unlocks." |
| **1:44–2:06** | Click **Close shift & issue receipt**. Receipt page: number **NG-2026…**, the **CLOSED · SIGNED** stamp, the SHA-256 root hash, the signed checklist. Cut to the side panel: **Chain verified** — “Every acknowledgement signature and the root hash match the stored rows.” Cursor clicks **Print / Save PDF**, then **Copy Markdown**. | "Close the shift, and Neogim issues a receipt: a receipt number, a timestamp, and a SHA-256 root hash over every item and every signature. The app re-checks every signature and the root hash on the spot — chain verified. It can be printed, saved as a PDF, or copied as Markdown. If anyone edits an item, a signer, or a time, the hash breaks." |
| **2:06–2:22** | Open **History**. Filter **Closed**, then tap the **Security** category chip, type "wallet" in the search box (one result). Cut to the **390 px phone** view of the same handover: bottom tab bar, stacked checklist cards, sticky close bar. | "History is a timeline of every handover, signature, and receipt — searchable by item, person, or location. And it works the same on a 390-pixel phone at the front desk: tap, sign, close." |
| **2:22–2:40** | Quick terminal cut: `aws agent-toolkit add-skill --skill-name aws-amplify` → `aws amplifygen3 deploy --env production`. Then a clean architecture card: **Amplify Gen 3 · PostgreSQL 17 · Better Auth · Data API · Row-Level Security · Keep-alive every 4 days**. | "It runs on the new **AWS Amplify Gen 3**: a Vite app on Amplify Hosting, a PostgreSQL 17 backend with Better Auth and a Data API, and row-level security that isolates every team. The close guard lives in the app *and* in a Postgres trigger. A four-day keep-alive keeps the free-tier backend awake while the judges are looking." |
| **2:40–2:52** | Cut to the dashboard stat cards, then the final card: **Neogim — neogim.amplify.app · github.com/… · Built for the AWS Amplify Your Ideas Competition**. | "Cost? Zero dollars a month on Amplify's Basic plan — there isn't even an AI call to pay for. The guard is deterministic code. A handover is not a message — it's a receipt. Thank you for watching my **AWS Amplify Your Ideas Competition** entry." |

**Narration word count:** 404 words → at ~150 words per minute ≈ **2:42**. The shot timings add up to
**2:52**, which leaves 8 seconds of headroom under the 3:00 limit; if the measured cut runs over 2:55,
trim the 0:34–0:52 paragraph (or the 2:22–2:40 terminal line).

---

## YouTube description (paste; keep the hashtag on line 1)

```
#AWSAmplifyCompetition
Neogim (넘김) — A handover is not a message. It's a receipt.
A signed shift-handover checklist for 24/7 teams. Critical items must be acknowledged before a shift can close.

Built for the AWS Amplify Your Ideas Competition (#workplace-efficiency).
Live: https://neogim.amplify.app
Code (MIT): https://github.com/dudgy0204-cyber/neogim

Stack: AWS Amplify Gen 3 (Hosting + PostgreSQL 17 + Better Auth + Data API + Row-Level Security), Vite + React + TypeScript, SHA-256 receipts verified offline. Basic plan: $0/month.
Demo data is fictional (Northlight Resort & Convention). Voice-over recorded by the author; no music.
```

## Pre-upload checklist

- [ ] Runtime is **< 3:00** (shown by the editor / YouTube).
- [ ] Competition named **verbally** at 0:00 and at the end.
- [ ] Description's **first line** is `#AWSAmplifyCompetition`.
- [x] Live and GitHub links filled in: https://neogim.amplify.app · https://github.com/dudgy0204-cyber/neogim (both load).
- [ ] No third-party logos, trademarks, copyrighted music, or real personal data are visible.
- [ ] Captions match the voice-over; 1080p; audio clear.
- [ ] Visibility: **Public** (not Unlisted).
- [ ] Cross-check done (Seoyun fact-check → Bbosongi cross-check) **before** upload.
