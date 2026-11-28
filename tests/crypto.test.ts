import { WrongPasswordError, decryptJson, encryptJson, generatePassword } from '../src/crypto';

const data = { firms: [{ name: 'Mleczarnia Alfa', phone: '+48 22 111 22 33' }] };

test('szyfrowanie i odszyfrowanie zwraca te same dane', async () => {
  const enc = await encryptJson(data, 'abcd-efgh', 1000);
  expect(await decryptJson(enc, 'abcd-efgh', 1000)).toEqual(data);
});

test('złe hasło rzuca WrongPasswordError', async () => {
  const enc = await encryptJson(data, 'dobre', 1000);
  await expect(decryptJson(enc, 'zle', 1000)).rejects.toBeInstanceOf(WrongPasswordError);
});

test('losowa sól i IV — dwa szyfrowania różnią się', async () => {
  const a = await encryptJson(data, 'x', 1000);
  const b = await encryptJson(data, 'x', 1000);
  expect(a.ct).not.toEqual(b.ct);
  expect(a.salt).not.toEqual(b.salt);
});

test('szyfrogram nie zawiera jawnego tekstu', async () => {
  const enc = await encryptJson(data, 'x', 1000);
  expect(Buffer.from(enc.ct, 'base64').toString('latin1')).not.toContain('Mleczarnia Alfa');
});

test('format hasła', () => {
  const pw = generatePassword();
  expect(pw).toMatch(/^[a-hjkmnp-z2-9]{4}(-[a-hjkmnp-z2-9]{4}){3}$/);
  expect(generatePassword()).not.toEqual(pw);
});
