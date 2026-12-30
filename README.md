# 🌌 Glimmer — Cosmic Social Platform

## Overview

Glimmer is a full-stack, cosmic-themed social web application designed to help users build meaningful connections through shared experiences. The platform blends real-time interaction, virtual companionship, and AI-powered assistance into an immersive, dark-mode cosmic environment.

Key ideas behind Glimmer:
- Friendship over followers
- Shared experiences over passive content
- Emotional engagement through playful, interactive features

---

## Getting Started

You need Node.js 22.12 or newer. Nothing else: without a `DATABASE_URL`, development uses a built-in PostgreSQL that keeps its data in `.data/`.

```sh
npm install
npm run dev
```

Then open http://localhost:5000. To try chat and games, sign up as a second user in a private window.

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the app with hot reload |
| `npm test` | Runs the rule and API tests on a temporary database |
| `npm run check` | Type-checks everything |
| `npm run build` and `npm start` | Builds and runs the production version |
| `npm run backup` | Saves the whole database to one file in `backups/` |
| `npm run restore <file>` | Loads a backup into a new, empty database |
| `npm run make-admin <username>` | Lets that user open the Admin page |
| `npm run db:generate` | Writes a migration after a change to `shared/schema.ts` |

Settings are optional in development. Copy `.env.example` to `.env` to change them.

---

## 3D graphics

The pet, the Memory Orb and the game room share one small engine in `client/src/graphics`:

| File | What it does |
| --- | --- |
| `noise.ts`, `surface.ts` | Procedural noise, and the normal, roughness and ambient occlusion maps made from it |
| `sky.ts` | A nebula painted into a high dynamic range sky that also lights the scene |
| `water.ts`, `motes.ts` | A lake with planar reflections, and floating particles |
| `effects.ts` | Glow, light shafts, motion blur and colour grading |
| `physics.ts` | Gravity, bouncing, rolling and springs |
| `quality.ts` | Four quality levels. "Automatic" times the drawing and picks one; people can change it on the Account page |

Everything is made by code. The only picture is `client/public/nebula.webp`, a still of the same sky for the other pages.

## Core Features

### ✨ Real-Time Social Interaction
- One-to-one real-time chat using WebSockets
- Ephemeral chat messages (automatically disappear after 24 hours)
- Friendship-based access control (only accepted friends can interact)
- Invitation links for people who have no account yet. Each one works for one person, for 14 days
- `/try` shows a pet, example memories and the games for one screen without an account

### 🌠 Memory Orb Universe
- Every memory becomes a small world in a 3D universe. Faint stars wait for new ones
- A memory is private, or shared with one friend or all friends, and then shines in their universe too
- The dashboard brings back one older memory each day
- Each memory contributes to a growing personal constellation
- AI-generated insights based on recent memories

### 🐾 Virtual Pet (Shared Co-Care System)
- Every new user gets an egg, which hatches after 4 days, or 3 when it is kept warm
- Out comes a Nuvari, an original creature made for Glimmer: petal ears, a floating seed star and a galaxy in its belly. It is drawn entirely in code (`client/src/components/pet/`)
- Every pet has its own colours and star freckles, reacts to each kind of care, and grows at levels 3 and 6
- Users choose **one accepted friend** from a list as their *Co-Care Partner*. When both care for the pet within a day, it grows faster
- A shared pet is maintained by both users (single pet, shared state)
- Pet stats include health, happiness, energy, bond, and mood. They drop when nobody cares for it, but a pet is never lost. A full bond raises its level
- Actions by either user affect the same pet in real time

### 🔔 Notifications and live status
- Messages, invitations, turns, memories and pet news appear in the bell, as numbers in the menu and as pop-ups with a sound (`server/notify.ts`)
- Web Push reaches phones and computers while Glimmer is closed, but only when nobody is looking at it. The keys are made by the server itself and kept in the database (`server/push.ts`, `client/public/sw.js`)
- Chats show "typing" and "seen". Games show whether the other player is there, and have a chat box of their own

### 🔥 Friendship Streaks & Activity Tracking
- Day streak: being online is enough. Days follow each person's own time zone
- Friendship streaks and scores: messages, shared memories, games and pet care earn points, up to 60 a day, from New Stars to Soulmates (`shared/friendship.ts`)
- Dashboard with a graph of the last two weeks, missed days, and things to do today
- Activity feed for recent actions (memories, pet care, interactions)

### 🎮 Games for Two
- 13 games, all inside Glimmer: against a friend from afar, or together on one device
- The rules are in `shared/rules/`. The server checks every move and hides what a player must not see

### 🤖 AI-Powered Features
- Cosmic Assistant chatbot for guidance and interaction
- AI-generated memory insights
- AI-driven pet interaction responses
- Powered by Groq, with Google Gemini as backup and built-in answers when neither is available

---

## Tech Stack

### Frontend
- **React + TypeScript**
- **Vite** for fast builds and development
- **Wouter** for lightweight routing
- **TanStack Query (React Query)** for server state management
- **Tailwind CSS** with custom cosmic theme
- **shadcn/ui** and **Radix UI** for accessible components
- **Framer Motion** for animations
- **Three.js** for 3D graphics (Memory Orb & pet visuals)

---

### Backend
- **Node.js + Express (TypeScript)**
- **Session-based authentication** using Passport.js
- **PostgreSQL-backed sessions** with connect-pg-simple
- **WebSocket server** (`ws`) that pushes chat, game, pet and friend updates
- RESTful API under `/api`

---

### Database
- **PostgreSQL** (hosted on Neon)
- **Drizzle ORM** for type-safe schema and queries

#### Key Tables
- `users` — authentication, counts, streaks, time zone
- `avatars` — uploaded profile pictures
- `daily_stats` — what each user did on each day
- `friends` — friendship relationships, status, streaks and scores
- `pets` — virtual pet state (shared ownership supported)
- `chat_messages` — ephemeral messages with timestamps
- `memories` — user memories with 3D metadata
- `activities` — dashboard activity feed
- `games` — multiplayer game state
- `notifications`, `push_subscriptions` — news for each user, and the devices that show it
- `contact_messages` — messages from the contact form

---

## Chat Expiry Logic (Ephemeral Chats)

- Chat messages are automatically deleted after **24 hours**
- Expired messages are never shown, and the server deletes them every hour
- Finished games are deleted after 7 days, the activity feed after 90 days and daily numbers after 120 days, so the database stays small

---

## Accounts

- New accounts are created only after a 6-digit code from the email is entered (`server/email-codes.ts`). Throwaway services, typing mistakes and domains without a mail server are refused before that (`server/email-address.ts`)
- Passwords need 10 characters of several kinds, nothing easy or personal (`shared/passwords.ts`), and must not be known from data leaks (`server/leaked-passwords.ts`)
- "Forgot password?" sends a code too, then logs out every device
- Emails go through [Brevo](https://www.brevo.com). Set `BREVO_API_KEY` and `MAIL_FROM`. Without them, development prints the codes in the terminal
- `shared/pages.ts` holds the titles and texts for search results and link previews. Set `PUBLIC_URL` if you use your own domain; Render's own address is found by itself

---

## Deployment

### Hosting
- **Render** for backend and frontend, **Neon** for PostgreSQL
- GitHub-connected auto-deploy on push to `main`
- `render.yaml` describes the server for Render. The database is on Neon, in the project "Glimmer DB" (Singapore)
- Use Neon's direct address, not the pooled one with `-pooler` in it
- Tables are updated when the server starts, also on databases made by older versions
- A new version that fails its health check never replaces the running one

### Backups
- Neon's free plan can only go back 6 hours, so run `npm run backup` regularly. It saves the database in `DATABASE_URL`
- A backup holds private data: keep it out of git and somewhere safe

### Limits
- Neon's free plan has 1 GB of storage and 100 compute hours a month. The database sleeps after 5 idle minutes, so the first request after a break is slower
- Run one server instance. Rate limits, live events and response times are kept in its memory; running several would need a shared store such as Redis
- Groq's free quota counts requests per model per day. When it runs out, Gemini answers, then the built-in answers

### Environment Variables
```env
NODE_ENV=production
DATABASE_URL=postgresql://...
SESSION_SECRET=...
GROQ_API_KEY=...
GEMINI_API_KEY=...

```
