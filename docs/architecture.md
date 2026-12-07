# Church Management SaaS - Architecture

## Overview
This platform is a multi-tenant SaaS application where each church gets an isolated workspace ("Google Classroom for Churches").

## Tech Stack (Free-First)
- **Mobile**: React Native, Expo, Expo Router, Zustand (Global State)
- **Backend**: Node.js, Express, TypeScript
- **Database**: Supabase PostgreSQL (Free Tier)
- **Authentication**: Supabase Auth (Free Tier)

## System Flow
1. **Signup/Login**: Handled by Mobile Client talking directly to Supabase Auth.
2. **Session Bootstrap**: Mobile calls Backend `/api/v1/auth/session-bootstrap` with JWT.
3. **Multi-tenant Hydration**: Backend uses Supabase Admin Client to fetch user's profile, memberships, roles, and permissions.
4. **Client Routing**: Mobile uses `AuthGuard` to intelligently route the user to Onboarding, Member Dashboard, or Admin Portal based on their memberships and role permissions.
5. **API Calls**: Mobile sends JWT and `x-organization-id` header to Backend. Backend middleware enforces multi-tenant isolation and RBAC.

## Folder Structure
- `/backend`: Node.js Express API.
- `/mobile`: React Native Expo app.
- `/database`: Supabase migrations, functions, and seed data.
- `/docs`: Technical documentation.
