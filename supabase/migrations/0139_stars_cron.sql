-- SPEC §142. Ամսվա քվեարկության փակում (ամեն գիշեր 00:10 Երևան) և հիշեցում 25-ին (10:00 Երևան)
select cron.schedule('star-close', '10 20 * * *', 'select star_votes_close()');
select cron.schedule('star-remind', '0 6 25 * *', 'select star_vote_remind()');
