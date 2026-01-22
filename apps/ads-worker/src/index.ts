// MVP placeholder: in produção este worker faria agregações (CTR/eCPM), pacing e jobs.
// Mantém o processo vivo para wiring futuro (Redis queue, cron, etc.).

console.log("[ads-worker] started");
setInterval(() => {
  console.log("[ads-worker] heartbeat", new Date().toISOString());
}, 30_000);

