-- 📍 Պահեստի հասցեն (տեքստով, ցույց տալու համար). կոորդինատները՝ base_lat/base_lng (հեռավորություն, երթուղի)
alter table firms add column if not exists base_address text check (length(base_address) <= 200);
grant update (base_address) on firms to authenticated;
