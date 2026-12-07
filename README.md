# Church Management SaaS ("GraceConnect")

A production-ready, multi-tenant Church Management platform designed with a "Free-First" architecture. 

"Every church gets its own digital church inside one shared platform." (Similar to Google Classroom).

## Architecture

- **Mobile App**: React Native (Expo Router)
- **Backend API**: Node.js, Express, TypeScript
- **Database / Auth**: Supabase

## Setup Instructions

### 1. Database Setup
1. Create a free project on [Supabase](https://supabase.com).
2. Run the SQL migrations found in `database/migrations/` in sequential order (001 to 008).
3. Run the SQL seed files found in `database/seed/` to populate the default roles and permissions.
4. Run the SQL function files found in `database/functions/`.

### 2. Backend Setup
1. `cd backend`
2. `npm install`
3. Copy `.env.example` to `.env` and fill in your Supabase details (Service Role Key required).
4. `npm run dev`

### 3. Mobile Setup
1. `cd mobile`
2. `npm install`
3. Copy `.env.example` to `.env` and fill in your Supabase Anon Key and Backend URL.
4. `npx expo start`

## Documentation
See the `docs/` folder for detailed technical documentation on:
- Architecture
- Multi-Tenant Data Isolation (RLS)
- Free-First Development Principles
