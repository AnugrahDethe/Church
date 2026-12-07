-- Migration: Enable Supabase Realtime for notification-driven tables
-- Run this in your Supabase SQL Editor to enable live push notifications
-- for announcements and prayer_requests.
--
-- This is required for the mobile app's in-app bell notification system
-- to receive INSERT events in real time.

-- Enable replication on announcements
ALTER TABLE public.announcements REPLICA IDENTITY FULL;

-- Enable replication on prayer_requests
ALTER TABLE public.prayer_requests REPLICA IDENTITY FULL;

-- Add tables to the supabase_realtime publication
-- (safe to run even if already added — uses IF NOT EXISTS logic)
DO $$
BEGIN
  -- Add announcements if not already in publication
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'announcements'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.announcements;
  END IF;

  -- Add prayer_requests if not already in publication
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'prayer_requests'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.prayer_requests;
  END IF;
END $$;
