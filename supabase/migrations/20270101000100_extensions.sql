-- House Dengeal — 0001 extensions and shared enums
create extension if not exists "pgcrypto";
create extension if not exists "citext";

create schema if not exists app_private;

-- Identity -------------------------------------------------------------
create type household_role as enum ('owner','administrator','member','viewer');

-- Money ----------------------------------------------------------------
create type transaction_kind as enum ('income','expense','transfer','refund','adjustment');
create type account_kind     as enum ('bank','mobile_money','cash','credit','savings','other');
create type bill_status      as enum ('scheduled','due','paid','skipped','cancelled');
create type rollover_mode    as enum ('none','carry_surplus','carry_all');

-- Inventory ------------------------------------------------------------
create type item_status      as enum ('active','under_maintenance','transferred','sold','donated','disposed','lost');
create type item_condition   as enum ('excellent','good','fair','poor','broken');
create type acquisition_kind as enum ('purchased','gift','inherited','built','transferred','unknown');
create type valuation_source as enum ('estimate','purchase_price','market_lookup','professional_appraisal');

-- Family ---------------------------------------------------------------
create type need_status      as enum ('have_it','running_low','needs_replacement','outgrown','no_longer_needed','wishlist');
create type need_priority    as enum ('low','medium','high');

-- Shopping -------------------------------------------------------------
create type shopping_status  as enum ('to_buy','saving','ordered','purchased','cancelled');

-- Planning -------------------------------------------------------------
create type reminder_kind    as enum ('maintenance','warranty','subscription','insurance','school','family','task','other');
create type schedule_freq    as enum ('daily','weekly','fortnightly','monthly','quarterly','biannual','yearly','custom');

-- Documents ------------------------------------------------------------
create type document_category as enum ('receipt','warranty','manual','insurance','property','school','identification','financial_statement','other');
