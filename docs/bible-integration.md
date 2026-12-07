# Bible Integration (Free Use Bible API)

This application uses the Free Use Bible API (helloao.org) for Bible content.

## Architecture

The Bible integration follows a strict Provider pattern in the backend:
1. `BibleProvider` interface defines the capabilities.
2. `FreeUseBibleProvider` implements these capabilities.
3. `BibleService` handles caching, normalizations, and preferences.

The mobile app NEVER communicates directly with the external Bible API. All traffic routes through our Node.js backend (`/api/v1/bible/*`). This ensures we can swap Bible providers in the future without updating the mobile app.

## API Setup

The Free Use Bible API is completely public and requires **NO API KEY**.
It serves static JSON files from `https://bible.helloao.org/api/`.

```env
FREE_USE_BIBLE_BASE_URL=https://bible.helloao.org/api
```

## Rate Limiting & Caching

Because the Free Use Bible API serves static files from a CDN without usage quotas or rate limits, aggressive caching is less about protecting quotas and more about performance and latency. 
Our backend implements an in-memory cache with TTLs.

## Search Functionality

The Free Use Bible API is a static file host and does not provide search capabilities. 
Search is currently not implemented on the backend and returns a `501 Not Implemented`. The mobile app gracefully handles this error.

## Database (Preferences)

We do NOT store the actual text of the Bible in our database. We only store the user's preferred Bible version ID in the `user_bible_preferences` table.

This table is protected by Supabase Row Level Security (RLS) ensuring users can only read and modify their own preference.
