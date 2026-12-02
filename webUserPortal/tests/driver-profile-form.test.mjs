import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';

const source = fs.readFileSync(new URL('../app/driver/driver-profile-form.tsx', import.meta.url), 'utf8');
const module = { exports: {} };
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
vm.runInNewContext(code, { module, exports: module.exports, require: (id) => id === 'react/jsx-runtime' ? jsx : id === 'react' ? { useState() {}, useEffect() {}, useRef() {} } : id === '../portal-path' ? { portalPath: (p) => p } : { VIcon: 'VIcon' }, Number, String, Boolean });
const { validateDriverProfileStep: check, isCompleteUaPhone } = module.exports;

const full = { fullName: 'Іван Петренко', phone: '+380501112233', noInn: false, inn: '1234567890',
  passportSeries: '', passportNumber: '123456', driverLicenseSeries: '', driverLicenseNumber: 'ABC123',
  vehicleTechSeries: '', vehicleTechNumber: 'T1', carPlate: 'AA1234BB', carMake: 'Fiat', carModel: 'Ducato',
  carYear: '2018', carLengthMm: '3000', carWidthMm: '1700', carHeightMm: '1800' };
const photo = { url: '/uploads/a.jpg' };
const allPhotos = Object.fromEntries(['passportPhotoMain', 'passportPhotoRegistration', 'driverLicensePhoto', 'vehicleTechPhoto', 'carPhotoFrontRight', 'carPhotoRearLeft', 'carPhotoInterior', 'selfiePhoto'].map((k) => [k, photo]));

test('portal driver profile accepts a complete profile on every step', () => {
  for (const step of [0, 1, 2, 3]) assert.equal(check(step, full, allPhotos), null);
});

test('portal driver profile asks for the same required fields as the app', () => {
  assert.equal(check(0, { ...full, phone: '0501112233' }, allPhotos), 'Некоректний номер телефону');
  assert.match(check(0, { ...full, inn: '' }, allPhotos), /ІПН/);
  assert.equal(check(0, { ...full, inn: '', noInn: true }, allPhotos), 'Додайте підтвердження відсутності ІПН');
  assert.equal(check(1, full, { ...allPhotos, passportPhotoRegistration: undefined }), 'Додайте фото сторінки прописки');
  assert.equal(check(2, { ...full, carYear: '1899' }, allPhotos), 'Вкажіть рік випуску авто');
  assert.equal(check(3, full, { ...allPhotos, selfiePhoto: { file: {} } }), null);
  assert.equal(check(3, full, { ...allPhotos, selfiePhoto: undefined }), 'Додайте селфі');
  assert.equal(isCompleteUaPhone('+38 050 111 22 33'), true);
});

test('portal driver profile really saves: multipart POST with only new photos, then the user name and phone', () => {
  assert.match(source, /api\("\/driver-profile\/me", token, \{ method: "POST", body: fd \}\)/);
  assert.match(source, /if \(file\) fd\.append\(key, file, file\.name\)/);
  assert.match(source, /api\("\/auth\/profile", token, \{ method: "PUT"/);
  assert.doesNotMatch(read('../app/driver/driver-portal.tsx'), /UploadPair/);
});
function read(p) { return fs.readFileSync(new URL(p, import.meta.url), 'utf8'); }
