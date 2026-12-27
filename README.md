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

## Core Features

### ✨ Real-Time Social Interaction
- One-to-one real-time chat using WebSockets
- Ephemeral chat messages (automatically disappear after 24 hours)
- Friendship-based access control (only accepted friends can interact)

### 🌠 Memory Orb Universe
- Users can share memories represented as stars in a 3D universe
- Each memory contributes to a growing personal constellation
- AI-generated insights based on recent memories

### 🐾 Virtual Pet (Shared Co-Care System)
- Each user owns a Nuvari, an original creature made for Glimmer: petal ears, a floating seed star and a galaxy in its belly. It is drawn entirely in code (`client/src/components/pet/`)
- Every pet has its own colours and star freckles, reacts to each kind of care, and grows at levels 3 and 6
- Users can assign **one accepted friend** as a *Co-Care Partner*
- A shared pet is maintained by both users (single pet, shared state)
- Pet stats include happiness, energy, bond, and mood. A full bond raises the pet's level
- Actions by either user affect the same pet in real time

### 🔥 Friendship Streaks & Activity Tracking
- Daily activity tracking to encourage consistent engagement
- Friendship streak logic based on consecutive interactions
- Activity feed for recent actions (memories, pet care, interactions)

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
- **react-snowfall** for ambient visual effects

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
- `users` — authentication, counts, streaks
- `friends` — friendship relationships & status
- `pets` — virtual pet state (shared ownership supported)
- `chat_messages` — ephemeral messages with timestamps
- `memories` — user memories with 3D metadata
- `activities` — dashboard activity feed
- `games` — multiplayer game state
- `contact_messages` — messages from the contact form

---

## Chat Expiry Logic (Ephemeral Chats)

- Chat messages are automatically deleted after **24 hours**
- Expired messages are never shown, and the server deletes them every hour
- Ensures storage remains clean and scalable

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
