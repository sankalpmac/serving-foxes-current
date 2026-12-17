ALTER TYPE public.follow_up_product ADD VALUE IF NOT EXISTS 'account_opening';
ALTER TYPE public.follow_up_product ADD VALUE IF NOT EXISTS 'card_terminals';
CREATE TYPE public.follow_up_process AS ENUM ('account_opening','card_terminals','energy','funding');
CREATE TYPE public.follow_up_direction AS ENUM ('inbound','outbound');