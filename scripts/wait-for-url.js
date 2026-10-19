// Attend qu'une adresse réponde avec succès (HTTP 2xx) avant de rendre la main.
// Utilisé par « npm run dev » pour ne démarrer le site qu'une fois l'API prête.
// Usage : node scripts/wait-for-url.js <url> [délai max en secondes, 90 par défaut]

const [url, timeoutArg] = process.argv.slice(2);
if (!url) {
  console.error('Usage : node scripts/wait-for-url.js <url> [secondes]');
  process.exit(2);
}

const timeoutMs = Number(timeoutArg ?? 90) * 1000;
const startedAt = Date.now();

for (;;) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
    if (response.ok) process.exit(0);
  } catch {
    // Pas encore disponible : on réessaie.
  }
  if (Date.now() - startedAt > timeoutMs) {
    console.error(
      `${url} ne répond toujours pas après ${timeoutMs / 1000} s. ` +
        'Vérifiez que PostgreSQL est démarré (npm run db:up) et consultez les messages de l’API.',
    );
    process.exit(1);
  }
  await new Promise((resolve) => setTimeout(resolve, 500));
}
