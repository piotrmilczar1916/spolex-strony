/** private/firms.json + private/haslo.txt → public/data.enc.json */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { encryptJson, generatePassword } from '../src/crypto';

const PW = 'private/haslo.txt';
if (!existsSync(PW)) {
  writeFileSync(PW, generatePassword() + '\n');
  console.log('Utworzono nowe hasło w', PW);
}
const password = readFileSync(PW, 'utf8').trim();
const firms = JSON.parse(readFileSync('private/firms.json', 'utf8'));
const payload = await encryptJson(firms, password);
writeFileSync('public/data.enc.json', JSON.stringify(payload));
console.log(`Zaszyfrowano ${firms.length} firm → public/data.enc.json`);
