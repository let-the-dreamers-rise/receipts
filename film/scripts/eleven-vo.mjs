// Generates the film narration with ElevenLabs. Run on a machine that can reach api.elevenlabs.io:
//   ELEVEN_API_KEY=... node film/scripts/eleven-vo.mjs   (from the repo root; reads app/.env too)
// Writes film/public/vo/vo<i>.mp3 for each line.
import fs from "node:fs";
for (const p of ["app/.env", ".env"]) if (fs.existsSync(p)) for (const l of fs.readFileSync(p, "utf8").split(/\r?\n/)) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, ""); }
const KEY = process.env.ELEVEN_API_KEY; if (!KEY) throw new Error("ELEVEN_API_KEY missing");
const VOICE = process.env.ELEVEN_VOICE ?? "nPczCjzI2devNBz1zQrb"; // "Brian": deep, calm narrator (premade)
const LINES = [
 {
  "i": 0,
  "text": "Crypto calls are sold on win rates. But the losing calls get deleted."
 },
 {
  "i": 1,
  "text": "Receipts keeps every call on the record."
 },
 {
  "i": 2,
  "text": "A caller seals a call on X Layer. Only its fingerprint goes on chain, before the market moves."
 },
 {
  "i": 3,
  "text": "Paying subscribers read it at once. Everyone else sees a lock. Even us."
 },
 {
  "i": 4,
  "text": "At the drand round, the time-lock opens for everyone."
 },
 {
  "i": 5,
  "text": "Then a public TapeOut circuit, almost twelve hundred NAND gates, rules win or loss."
 },
 {
  "i": 6,
  "text": "A second circuit scores it, in R."
 },
 {
  "i": 7,
  "text": "Nobody types the result."
 },
 {
  "i": 8,
  "text": "And anyone can re-run every gate in the browser."
 },
 {
  "i": 9,
  "text": "Callers are ranked by what their calls actually did. A loss costs one R."
 },
 {
  "i": 10,
  "text": "Followers pay in U S D T to read calls first. Ninety percent goes to the caller."
 },
 {
  "i": 11,
  "text": "And every receipt lands in the caller's Telegram."
 },
 {
  "i": 12,
  "text": "Prices come from X Layer's own pools."
 },
 {
  "i": 13,
  "text": "Receipts. Sealed on X Layer. Ruled by TapeOut."
 }
];
fs.mkdirSync("film/public/vo", { recursive: true });
for (const { i, text } of LINES) {
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}?output_format=mp3_44100_128`, {
    method: "POST", headers: { "xi-api-key": KEY, "content-type": "application/json" },
    body: JSON.stringify({ text, model_id: "eleven_multilingual_v2", voice_settings: { stability: 0.5, similarity_boost: 0.8, style: 0.25, use_speaker_boost: true } }),
  });
  if (!r.ok) throw new Error(`line ${i}: ${r.status} ${await r.text()}`);
  fs.writeFileSync(`film/public/vo/vo${i}.mp3`, Buffer.from(await r.arrayBuffer()));
  console.log("ok", i, text);
}
