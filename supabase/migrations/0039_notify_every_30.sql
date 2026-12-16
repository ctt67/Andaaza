-- Result emails and pushes were checked every 10 minutes. Every 30 is enough and cuts server CPU.
select cron.alter_job(job_id := (select jobid from cron.job where jobname = 'andaaza-result-emails'), schedule := '*/30 * * * *');
