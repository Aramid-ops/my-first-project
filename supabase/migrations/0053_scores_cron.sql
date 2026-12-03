-- Օրական. վճարման ուշացման միավորներ (−2/օր) և ❤ թղթի ժամկետի հիշեցում (SPEC §45)
select cron.schedule('daily-scores', '30 6 * * *', 'select public.daily_scores()');
