#!/bin/bash
# Բազայի թեստեր տեղական Postgres-ում (Supabase-ի auth/net/storage-ի պարզ նմանակներով)
set -e
cd "$(dirname "$0")/../.."
DB=matakarar_test
psql() { su postgres -c "psql -q -v ON_ERROR_STOP=1 -d $DB" ; }
su postgres -c "psql -q -c 'drop database if exists $DB' -c 'create database $DB'" 2>/dev/null
{
cat <<'SQL'
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, created_at timestamptz default now(), last_sign_in_at timestamptz, banned_until timestamptz);
create table auth.refresh_tokens (id bigserial, user_id text);
create table auth.sessions (id uuid default gen_random_uuid(), user_id uuid);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
create publication supabase_realtime;
create schema if not exists extensions;
create schema net; create table net.q (id serial, url text, body jsonb);
create function net.http_post(url text, body jsonb, headers jsonb) returns bigint language sql as $$ insert into net.q(url, body) values (url, body) returning id $$;
SQL
# իրական բազայի հերթականությամբ. ադմինի 05xx-ը կիրառվել են հավելվածի որոշակի միգրացիայից հետո (after), նորերը՝ վերջում
ordered=$(ls supabase/migrations/*.sql | python3 -c "
import sys,re
after={500:136,501:136,502:139,503:139,504:140}
fs=[l.strip() for l in sys.stdin]
n=lambda f:int(re.search(r'/(\d+)_',f).group(1))
out=[]
for f in [f for f in fs if n(f)<500]:
    out.append(f)
    out+=[g for g in fs if after.get(n(g))==n(f)]
out+=[f for f in fs if n(f)>=500 and n(f) not in after]
print('\n'.join(out))")
for f in $ordered; do
  case "$f" in *_cron.sql) continue;; esac
  # տեղում չկան pg_net, storage — դրանց մասերը բաց ենք թողնում
  python3 - "$f" <<'PY'
import sys,re
s=open(sys.argv[1],encoding='utf-8').read()
s=s.replace('create extension if not exists pg_net;','')
s=re.sub(r"insert into storage\.buckets[^;]*;", "", s)
s=re.sub(r"drop policy if exists (media|kyc|receipts)_\w+ on storage\.objects;", "", s)
s=re.sub(r"create policy (media|kyc|receipts)_\w+ on storage\.objects[\s\S]*?\);\n", "", s)
print(s)
PY
done
echo "grant usage on schema auth, net to authenticated; grant execute on function auth.uid(), auth.jwt() to authenticated; grant all on all tables in schema net to authenticated; grant all on all sequences in schema net to authenticated;"
sed "s#\\\\i supabase/seed/demo.sql#\\\\i $(pwd)/supabase/seed/demo.sql#" supabase/tests/security.sql
} | psql ${PSQL_ECHO:-}
