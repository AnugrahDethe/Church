# Church Management SaaS ("GraceConnect")

A production-ready, multi-tenant Church Management platform designed with a "Free-First" architecture. 

"Every church gets its own digital church inside one shared platform." (Similar to Google Classroom).

## Architecture

- **Mobile App**: React Native (Expo Router)
- **Backend API**: Python 3.14, FastAPI, Uvicorn
- **Database / Auth**: Supabase

## Setup Instructions

### 1. Database Setup
1. Create a free project on [Supabase](https://supabase.com).
2. Run the SQL migrations found in `database/migrations/` in sequential order (001 to 008).
3. Run the SQL seed files found in `database/seed/` to populate the default roles and permissions.
4. Run the SQL function files found in `database/functions/`.

### 2. Backend Setup
1. `cd backend`
2. Run `python -m venv .venv` and `.venv\Scripts\python.exe -m pip install -r python_api/requirements.txt`.
3. Copy `.env.example` to `.env` and fill in your Supabase details (Service Role Key required).
4. Run `.venv\Scripts\python.exe -m python_api`. See [backend instructions](backend/python_api/README.md).

### 3. Mobile Setup
1. `cd mobile`
2. `npm install`
3. Copy `.env.example` to `.env` and fill in your Supabase Anon Key and Backend URL.
4. Run `npm start` and wait for the MyChurchly ready message for your phone before scanning the Expo Go QR code. Keep this terminal running and leave MyChurchly open. Save a screen edit to test it with Fast Refresh. If the Expo Go developer menu shows “Enable Fast Refresh”, tap it once.

## Documentation
See the `docs/` folder for detailed technical documentation on:
- Architecture
- Multi-Tenant Data Isolation (RLS)
- Free-First Development Principles
