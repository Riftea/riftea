// scripts/confirm-production.js
// Exige confirmación interactiva antes de cualquier script *:production.
const readline = require("readline");

const PHRASE = "PRODUCCION";
const script = process.env.npm_lifecycle_event || "(desconocido)";

if (!process.stdin.isTTY) {
  console.error(`❌ "${script}" bloqueado: los comandos de PRODUCCIÓN requieren confirmación interactiva en una terminal.`);
  process.exit(1);
}

console.warn(`\n⚠️  Estás por ejecutar "${script}" contra PRODUCCIÓN.`);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.question(`Escribí ${PHRASE} para continuar (cualquier otra cosa cancela): `, (answer) => {
  rl.close();
  if (answer.trim() !== PHRASE) {
    console.error("Cancelado.");
    process.exit(1);
  }
  console.log("Confirmado.");
});
