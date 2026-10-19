// NestJS 12 est publié en modules ES, mais certains paquets officiels (@nestjs/throttler 6.x)
// sont encore en CommonJS et font require('@nestjs/common'). Sous Jest, ce require() échoue
// si @nestjs/common est encore en cours d'évaluation (« require(esm) in a cycle »).
// On charge donc entièrement ces modules avant le code testé. (Sous Node, hors Jest,
// le problème ne se pose pas.)
await import('@nestjs/common');
await import('@nestjs/core');
