-- Run once in Supabase SQL Editor.
-- Server-only table: it is NOT exposed through /api/db/query, so API keys stay private.
-- Use SUPABASE_SERVICE_ROLE_KEY on the server (recommended). If you only use the anon key,
-- run the enable row level security line below.

create table if not exists public.doctor_sms_settings (
  doctor_phone text primary key,
  public_code text unique,
  sms_prescription_enabled boolean not null default false,
  sms_appointment_enabled boolean not null default false,
  sms_followup_enabled boolean not null default false,
  followup_send_hour integer not null default 8,
  sent_followup_keys jsonb not null default '{}'::jsonb,
  api_url text default '',
  api_method text default 'GET',
  api_key text default '',
  sender_id text default '',
  prescription_template text,
  appointment_template text,
  followup_template text,
  updated_at timestamptz default now()
);

alter table public.doctor_sms_settings add column if not exists sms_followup_enabled boolean not null default false;
alter table public.doctor_sms_settings add column if not exists followup_send_hour integer not null default 8;
alter table public.doctor_sms_settings add column if not exists followup_template text;
alter table public.doctor_sms_settings add column if not exists sent_followup_keys jsonb not null default '{}'::jsonb;

alter table public.doctor_sms_settings enable row level security;

