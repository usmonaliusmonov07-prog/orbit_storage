# Orbit Storage 3.0 — Payme billing

S3 tamoyillariga asoslangan, haqiqiy server va diskda doimiy saqlashga ega obyekt ombori. VS Code orqali ishga tushadi. Interfeys o‘zbek tilida.

## Payme va billing

Yangi to‘lov ulanishi: **[PAYME_SOZLASH_UZ.md](PAYME_SOZLASH_UZ.md)**. Merchant ID, serverdagi maxfiy kalit va tashqi HTTPS manzil kerak. Standart holatda haqiqiy to‘lov o‘chiq.

## Billing yangilanishi

Mavjud loyihangizni yangilash, tariflar va to‘lov sozlamalari: **[YANGILASH_UZ.md](YANGILASH_UZ.md)**. Avval zaxira oling; `storage` va `.env` fayllarini saqlang.

## 1. Tez ishga tushirish

1. ZIP faylni **Extract All / Hammasini ajratib olish** orqali oching. C diskda joy kam bo‘lsa, loyihani D diskka ajrating, masalan `D:\OrbitStorage`.
2. VS Code → **File → Open Folder** orqali ichida `package.json` turgan `orbit-storage` papkasini oching.
3. **Terminal → New Terminal** bosing.
4. Node.js borligini tekshiring:

   ```powershell
   node -v
   ```

   Node.js **22.13 yoki yangiroq** kerak. Node.js 24 yoki yangiroq versiya mos keladi. Node.js o‘rnatilmagan bo‘lsa, [rasmiy saytdan](https://nodejs.org/) o‘rnating va VS Code’ni qayta oching.

5. Serverni boshlang:

   ```powershell
   npm.cmd start
   ```

6. Brauzerda **http://127.0.0.1:5000** ni oching.
7. Birinchi kirishda login va kamida 10 belgili parol bilan administrator yarating. Standart login/parol yo‘q.
8. Administrator menyusida **Billing boshqaruvi** orqali mijozlar va to‘lovlarni ko‘rasiz. Tizimdan chiqqanda tarif tanlash va ro‘yxatdan o‘tish sahifasi ochiladi.
9. **Bucket yaratish** → nom, masalan `mening-loyihalarim` → **Fayl yuklash**.

Qo‘shimcha paket o‘rnatish, `npm install`, Python, MySQL yoki Docker shart emas. Lokal fayl saqlash internetsiz ishlaydi. Payme to‘lovlari uchun internet va tashqi HTTPS server kerak; Node.js’ni birinchi marta yuklab olishga kerak bo‘lishi mumkin.

**Muqobil usullar:** `BOSHLASH.cmd` faylini oching yoki VS Code’da F5 → `Orbit Storage server` ni tanlang. Serverni to‘xtatish: terminalda **Ctrl+C**. Live Server ishlatilmaydi: bu loyiha server talab qiladi.

PowerShell `npm.ps1 cannot be loaded` desa:

```powershell
npm.cmd start
```

## 2. Nimalar ishlaydi?

| Imkoniyat | Qanday ishlaydi |
| --- | --- |
| Tariflar va billing | 5 GB bepul; 10 GB dan 1 TB gacha pullik tarif; 30 kunlik obuna va Payme tasdig‘i |
| Ro‘yxatdan o‘tish | Ism-familiya, email, telefon, login, parol va tarif tanlash |
| Hisoblarni ajratish | Har hisobga alohida fayllar, kvota, API kalitlari va tarix |
| Login va birinchi sozlash | O‘zingiz administrator yaratasiz; parol scrypt bilan xeshlanadi |
| Bucketlar | Yopiq saqlash guruhlari; nomlash tekshiruvi; faqat bo‘sh bucket o‘chiriladi |
| Fayl yuklash | Drag-and-drop yoki fayl tanlash; 4 MiB bo‘laklar; 2 ta fayl parallel |
| Davom ettirish | Server qabul qilgan bo‘laklar 24 soat saqlanadi; shu fayl va ichki papkani qayta tanlang |
| SHA-256 | Har bir bo‘lak tekshiriladi; yig‘ilganda qayta tekshiruv va to‘liq fayl xeshi hisoblanadi |
| Fayl versiyalari | Bir xil bucket va key qayta yuklansa, oldingi nusxa saqlanadi |
| Yuklab olish | Diskdan oqim orqali; HEAD, ETag va bir byte oralig‘i uchun Range so‘rovi |
| Qidiruv | Bucket, fayl nomi yoki key; saralash; sahifalash |
| Ulashish | 1 soat, 24 soat yoki 7 kunlik, bekor qilinadigan havola |
| Savatcha | Qaytarish yoki barcha versiyalari bilan butunlay o‘chirish |
| REST API | Alohida faqat o‘qish yoki o‘qish/yozish kalitlari |
| Monitoring | Diskdagi joy, RAM, faol yuklashlar, so‘rovlar va faoliyat tarixi |
| Interfeys | Kompyuter/telefon ko‘rinishi, yorug‘ va qorong‘i rejim |
| Zaxira va tekshiruv | `npm.cmd run backup`, `npm.cmd run check` |

### Muhim farq

**Bu AWS S3’ning to‘liq nusxasi yoki S3 SDK bilan mos server emas.** Bucket, object key, metadata, versiyalash va bo‘lakli yuklash modelini amalga oshiradi. API — loyihaning o‘z REST API’si. AWS SigV4, boto3, AWS CLI, IAM, cross-region replication va S3 storage class’lar qo‘llanmaydi.

Topshiriqda aynan AWS CLI/boto3 mosligi shart bo‘lsa, shu talab uchun haqiqiy S3-mos saqlash serveri bilan integratsiya zarur. Ushbu versiya bir kompyuterli o‘quv loyiha va kichik mahalliy foydalanish uchun.

## 3. Disk va port sozlamalari

`.env.example` faylidan `.env` nusxa yarating. PowerShell:

```powershell
Copy-Item .env.example .env
```

Masalan:

```dotenv
HOST=127.0.0.1
PORT=5000
DATA_DIR=D:/OrbitData
QUOTA_GB=20
MAX_FILE_GB=2
COOKIE_SECURE=0
```

Sozlamani o‘zgartirgach serverni qayta boshlang. `DATA_DIR` mavjud bo‘lmasa yaratiladi. **QUOTA_GB admin hisobining limitidir; mijoz limitlari tarif bo‘yicha hisoblanadi. Bu sozlama diskka fizik xotira qo‘shmaydi.** Diskdagi haqiqiy bo‘sh joy ham tekshiriladi.

Ma’lumotlar standart holda loyiha ichidagi `storage` papkasida saqlanadi:

| Joy | Mazmuni |
| --- | --- |
| `storage/orbit.sqlite` | Hisoblar, obunalar, to‘lov arizalari, tasdiqlangan tushumlar, bucket, obyekt, versiya, ruxsat va faoliyat ma’lumotlari |
| `storage/blobs/` | To‘liq saqlangan fayllar; xavfsiz UUID nomlari bilan |
| `storage/parts/` | Hali tugamagan yuklash bo‘laklari |
| `storage/server.lock` | Bitta saqlash papkasini ikkita server ochishini cheklaydi |

Fayllarning original nomlari disk yo‘li sifatida ishlatilmaydi. Masalan `hujjatlar/hisobot.pdf` — obyektning **key** qiymati; haqiqiy fayl UUID bilan saqlanadi.

**Diskni ko‘chirish:** serverni to‘xtating, butun `storage` papkasini yangi joyga nusxalang, `.env` dagi `DATA_DIR` ni yangi joyga belgilang. Faqat bazani yoki faqat `blobs` papkasini ko‘chirmang. Tekshiruv tugamaguncha asl nusxani saqlang.

## 4. Uzilgan yuklashni davom ettirish

1. Server qayta ishga tushgan bo‘lsa, `npm.cmd start` ni bajaring.
2. Login qiling va **Yuklashlar** sahifasini oching.
3. Tugamagan fayl yonidagi **Faylni tanlash** ni bosing.
4. Avvalgi faylning o‘zini, o‘sha bucket va ichki papka bilan tanlang.
5. Serverdagi mavjud bo‘laklar tanlangan fayl bilan SHA-256 orqali taqqoslanadi. Faqat yetishmagan yoki farq qiladigan bo‘laklar yuboriladi.

Brauzer sahifasi yopilsa, u yangi fayl bo‘laklarini yuborishni davom ettira olmaydi. Allaqachon serverga kelgan bo‘laklar qoladi. Faoliyatsiz yuklashlar 24 soatdan keyin tozalanadi; tayyor fayllar bu sabab bilan o‘chirilmaydi. Server yakuniy birlashtirishni boshlab bo‘lgan bo‘lsa, sahifa yopilsa ham yakunlashi mumkin.

## 5. Versiyalar va savatcha

- `bucket + key` bir xil bo‘lsa yangi versiya yaratiladi. Oldingi nusxalar joy egallashda davom etadi.
- Faylni bosing → **Versiyalar** → oldingi nusxani yuklab oling yoki joriy qiling.
- Versiyani joriy qilish yangi fayl nusxasini yaratmaydi; eski versiya joriy ko‘rsatkichga aylanadi.
- Oddiy o‘chirish faylni savatchaga o‘tkazadi, fizik joy darhol bo‘shamaydi.
- **Savatcha → Butunlay o‘chirish** faylning barcha versiyalarini o‘chiradi. Bu amal qaytarilmaydi.
- Fayl savatchaga o‘tkazilganda uning ulashish havolalari bekor qilinadi.
- Havola yaratilgan paytdagi versiyaga bog‘langan: keyingi yuklash uni boshqa mazmunga o‘zgartirmaydi.
- 127.0.0.1 bilan yaratilgan havola faqat shu kompyuterda ishlaydi. Boshqa kompyuter uchun tarmoq manzili va server kirishi sozlanishi kerak.

## 6. API misoli

**Sozlamalar → API kalitlari → Yaratish → O‘qish / yozish**. Kalitni ko‘chirib oling; to‘liq qiymat qayta ko‘rsatilmaydi.

PowerShell terminalida:

```powershell
$env:ORBIT_API_KEY='BU_YERGA_OZ_KALITINGIZ'
node examples/upload.mjs "D:\misol.txt" mening-loyihalarim
```

Ichki papka uchun:

```powershell
node examples/upload.mjs "D:\misol.txt" mening-loyihalarim hujjatlar/misol.txt
```

Bu misol standart Node.js bilan ishlaydi. Faylni bo‘laklarda o‘qiydi, kalitni logga chiqarmaydi. Boshqa server manzili uchun `ORBIT_URL` muhit o‘zgaruvchisini belgilang.

To‘liq endpointlar: [docs/API.md](docs/API.md).

## 7. Zaxira nusxa va yaxlitlik tekshiruvi

Avval serverni **Ctrl+C** bilan to‘xtating. Quyidagi buyruqlar ishlayotgan saqlash papkasiga yozmaydi — server faol bo‘lsa ishni rad etadi.

```powershell
npm.cmd run check
npm.cmd run backup
```

Zaxirani boshqa diskka saqlash:

```powershell
npm.cmd run backup -- --output D:/OrbitBackups
```

Tekshiruv SQLite bazasini va har bir versiyaning hajmi/SHA-256 qiymatini solishtiradi. Zaxira nusxa `backups/orbit-SANA-VAQT` ichida yaratiladi. `DATA_DIR` ni alohida ko‘rsatish uchun backup buyrug‘iga `--data D:/OrbitData` qo‘shish mumkin.

**Tiklash:** serverni to‘xtating. Amaldagi saqlash papkasining xavfsiz nusxasini saqlang. Zaxiradagi fayllarni yangi alohida papkaga nusxalang; `.env` ichidagi `DATA_DIR` ni o‘sha papkaga yo‘naltiring. `npm.cmd run check` muvaffaqiyatli bo‘lgach serverni boshlang. Zaxira ichidagi `BACKUP_INFO.txt` ma’lumot uchun, ishlashga xalaqit bermaydi.

Disk ishdan chiqishiga qarshi zaxirani boshqa fizik diskda saqlang. Mahalliy bitta diskdagi nusxalar AWS darajasidagi ko‘p markazli saqlash kafolatini bermaydi.

## 8. Xatoliklarni hal qilish

| Xabar / holat | Yechim |
| --- | --- |
| `node` tanilmadi | Node.js o‘rnating, so‘ng VS Code’ni qayta oching |
| `node:sqlite` topilmadi | Node.js 22.13+ ga yangilang; v2 test qilingan versiya 24.22.3 |
| `package.json` topilmadi | Terminalni aynan `package.json` bor papkada oching |
| Port band | `.env` da `PORT=5050`; keyin `http://127.0.0.1:5050` |
| Sahifa ochilmayapti | Terminalda server ishlab turganini va portni tekshiring; Live Server emas |
| `Bu DATA_DIR bilan server allaqachon ishlayapti` | Boshqa ishga tushirilgan serverni to‘xtating; ma’lumotlar papkasini o‘chirmang |
| Yuklashda joy yetmaydi | Versiyalar va savatchani tekshiring; birlashtirishda vaqtincha taxminan 2 baravar joy kerak |
| Fayl SHA-256 tekshiruvidan o‘tmadi | Qayta urining; diskdagi bo‘lak shikastlangan bo‘lsa u qayta yuborilishi uchun ro‘yxatdan olinadi |
| Juda ko‘p kirish urinishlari | 5 daqiqa kuting; login va parolni tekshiring |
| Sessiya muddati tugadi | Qayta login qiling; fayllar saqlanib qoladi |
| Parol unutilgan | Avtomatik parol tiklash yo‘q; `storage` ni o‘chirmang. Hisobni tiklash alohida ma’muriy ish talab qiladi |

## 9. Ishlash chegaralari

- Bitta server jarayoni, bitta administrator va ro‘yxatdan o‘tadigan mijoz hisoblari. Bu taqsimlangan yuqori yuklamali cloud xizmat emas.
- Standart bitta fayl limiti 2 GiB. Admin kvotasi standart 20 GiB; mijoz kvotasi 5 GiB yoki tasdiqlangan tarifga teng. Fayllarning barcha versiyalari kvotaga kiradi.
- Server bo‘yicha 20 tagacha tugamagan yuklash; har hisob uchun 100 bucket, 20 API kaliti, 500 faol ulashish havolasi. Bucket nomlari server bo‘yicha yagona.
- 2 ta fayl brauzerdan parallel; serverda 6 tagacha bo‘lak va 2 tagacha birlashtiruvchi worker.
- Faoliyat tarixi taxminan oxirgi 5 000 ta yozuvni saqlaydi; bu o‘zgarmas audit jurnali emas.
- SQLite metadata so‘rovlari asosiy jarayonda qisqa, sinxron bajariladi. Juda katta kataloglar va katta ko‘p foydalanuvchili yuklama uchun alohida DB va saqlash infratuzilmasi kerak.
- Server/disk holati va tarmoq ishlash tezligiga ta’sir qiladi. Har qanday sharoitda “hech qachon qotmaydi” kafolati berilmaydi. Bajarilgan sinovlar [docs/TEST_NATIJALARI.md](docs/TEST_NATIJALARI.md) da.
- Avtomatik replikatsiya, shifrlangan disk saqlashi, antivirus, IAM, MFA, monitoring ogohlantirishlari va cloud deployment bu paketga kiritilmagan.
- Tayyor obyekt yozilgach baza yangilanadi; yakunlanmagan obyekt ro‘yxatga chiqmaydi. Elektr kesilishi va disk kontrolleri nosozligidan mutlaq himoya yo‘q.

## 10. Tarmoqqa chiqarish

Standart holda faqat shu kompyuterdan ochiladi. Dastlabki administratorni lokal rejimda yarating. Tarmoq yoki internetga chiqarish uchun HTTPS reverse proxy, aniq `APP_ORIGIN`, firewall, zaxira va kirish nazorati kerak. Ushbu ZIP internetga avtomatik joylanmaydi.

Reverse proxy ortida `HOST=127.0.0.1`, `APP_ORIGIN=https://storage.example.uz`, `COOKIE_SECURE=1` ishlating. Proxy tashqi `Host` ni saqlab uzatsin. Oddiy HTTP mahalliy foydalanishda `COOKIE_SECURE=0` qoladi. APP_ORIGIN yo‘q bo‘lsa faqat localhost/127.0.0.1 hostlari qabul qilinadi.

## 11. Loyiha tuzilishi

| Fayl | Vazifa |
| --- | --- |
| `server.mjs` | Serverni boshlash va sozlamalarni o‘qish |
| `src/app.mjs` | HTTP API, kirish, bucketlar, fayllar, versiyalar, ulashish |
| `src/core.mjs` | SQLite sxemasi, validatsiya, parol va yordamchi funksiyalar |
| `src/billing.mjs` | Tariflar, obuna limiti, to‘lov arizalari va admin tasdiqlashi |
| `public/billing-ui.js` | Tarif, ro‘yxatdan o‘tish, billing va mijozlar sahifalari |
| `tests/billing.test.mjs` | Hisoblarni ajratish, billing va kvota sinovlari |
| `tests/migration.test.mjs` | v1 → v2 migratsiyasi va eski fayllarni saqlash sinovi |
| `src/uploads.mjs` | Bo‘lakli yuklash, holat, davom ettirish va tiklash |
| `src/assemble-worker.mjs` | Fayl bo‘laklarini alohida threadda yig‘ish va tekshirish |
| `public/` | O‘zbekcha boshqaruv paneli, CSS va brauzer JS |
| `tests/storage.test.mjs` | Integratsion va parallel yuklama sinovlari |
| `examples/upload.mjs` | REST API bilan fayl yuklash misoli |
| `scripts/` | Zaxira nusxa va yaxlitlik tekshiruvi |

Ustozga tushuntirish uchun: [docs/LOYIHA_IZOHI.md](docs/LOYIHA_IZOHI.md).


## Orbit Storage 2.1 — UZS tariflar

Barcha narxlar so‘mda: 5 GB bepul, 10 GB 79 000, 20 GB 149 000, 50 GB 349 000, 100 GB 649 000, 200 GB 1 199 000, 500 GB 2 599 000, 1 TB 4 999 000 so‘m / 30 kun.

**To‘lov tizimi:** Payme Merchant API orqali tasdiqlangan to‘lovdan keyin tarif avtomatik ochiladi. Sozlash: PAYME_SOZLASH_UZ.md. CLICK faqat qo‘lda tekshiriladigan havola. Bank kartasining ko‘rsatilishi Payme tushum hisobini o‘zgartirmaydi.

Eski versiyadan yangilash uchun `YANGILASH_UZ.md` ni o‘qing. Mavjud `storage/`, `.env` va `backups/` papkalarini **hech qachon** yangi fayllar bilan almashtirmang.
