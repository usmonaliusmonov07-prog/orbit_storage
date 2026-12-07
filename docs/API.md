# Orbit Storage REST API

Asosiy manzil: `http://127.0.0.1:5000`. Barcha `/api` javoblari JSON, fayl yuklab olish bundan mustasno. AWS S3 protokoli/SigV4 qo‘llanmaydi.

## Autentifikatsiya

Brauzer: HttpOnly `orbit_session` cookie, holatni o‘zgartiruvchi so‘rovlarda `X-CSRF-Token`. `/api/session` login qilingan sessiya uchun CSRF qiymatini qaytaradi.

Tashqi dastur: `Authorization: Bearer orb_...`. API kaliti **Sozlamalar** sahifasida yaratiladi. `read` kaliti o‘qiydi, `write` kaliti o‘qish va ma’lumotlarni o‘zgartirishga ruxsat beradi. API kalitlari sessiya, parol, tizim sozlamalari yoki boshqa kalitlarni boshqara olmaydi.

## Endpointlar

| Usul | Manzil | Natija |
| --- | --- | --- |
| GET | `/api/health` | Ochiq health check |
| GET | `/api/session` | Hisob yaratilganligi va joriy sessiya |
| POST | `/api/setup` | Birinchi lokal administrator: `{username,password}` |
| POST | `/api/login` | `{username,password}` bilan kirish |
| POST | `/api/logout` | Sessiyani yopish |
| POST | `/api/password` | `{current,password}`; boshqa sessiyalarni bekor qilish |
| GET | `/api/stats` | Jami obyektlar, hajmlar, faoliyat |
| GET | `/api/system` | Server va disk ko‘rsatkichlari; faqat sessiya |
| GET | `/api/buckets` | `{items:[...]}` |
| POST | `/api/buckets` | `{name,description?}` → `201`, bucket |
| DELETE | `/api/buckets/:id` | Faqat bo‘sh bucketni o‘chirish |
| GET | `/api/objects` | `q`, `bucket`, `sort`, `page`, `limit`, `trash` parametrlari |
| GET | `/api/objects/:id` | Metadata va barcha versiyalar |
| GET / HEAD | `/api/objects/:id/download` | Joriy fayl; `?version=UUID`; bir Range oralig‘i |
| DELETE | `/api/objects/:id` | Savatchaga o‘tkazish; havolalarni bekor qilish |
| POST | `/api/objects/:id/restore` | Savatchadan tiklash |
| DELETE | `/api/objects/:id/purge` | Savatchadagi obyektni barcha versiyalari bilan butunlay o‘chirish |
| POST | `/api/objects/:id/versions` | `{version_id}` → shu versiyani joriy qilish |
| POST | `/api/objects/:id/share` | `{hours:1\|24\|168}` → `{id,path,expires_at}` |
| GET | `/api/uploads` | Faol/tugamagan yuklashlar |
| POST | `/api/uploads` | Yangi yuklash yoki mos tugamagan yuklashni davom ettirish |
| GET | `/api/uploads/:id` | Holat, qabul qilingan bo‘laklar va SHA-256 qiymatlari |
| PUT | `/api/uploads/:id/parts/:number` | 0 dan boshlanadigan bo‘lak raqami; raw bytes |
| POST | `/api/uploads/:id/complete` | `202`; birlashtirishni boshlash; takroriy so‘rov idempotent |
| DELETE | `/api/uploads/:id` | Tugamagan, ayni paytda ishlamayotgan yuklashni bekor qilish |
| GET | `/api/shares` | Havolalar ro‘yxati; sirli token qaytarilmaydi |
| DELETE | `/api/shares/:id` | Havolani bekor qilish |
| GET / POST | `/api/keys` | Kalitlar ro‘yxati / `{label,scope}` bilan yaratish; faqat sessiya |
| DELETE | `/api/keys/:id` | Kalitni bekor qilish; faqat sessiya |
| GET | `/api/activity?page=1` | 30 tadan faoliyat yozuvlari |
| GET / HEAD | `/s/:token` | Vaqtinchalik ochiq yuklab olish |

`sort`: `newest`, `oldest`, `name`, `largest`. `limit`: 1–100, standart 25. `trash=1` savatchani ko‘rsatadi. Vaqtlar JSON javoblarida Unix millisekundlarda.

## Bo‘lakli yuklash

1. `POST /api/uploads`:

   ```json
   {
     "bucket_id": "BUCKET_UUID",
     "key": "hujjatlar/hisobot.pdf",
     "size": 5432100,
     "mime": "application/pdf",
     "fingerprint": "64_belgili_kichik_hex_sha256"
   }
   ```

2. Javobdan `id`, `chunk_size` (4194304), `parts`, `state` oling. Fingerprint bir xil faylni qayta aniqlash uchun; server har bir bo‘lakning mazmunini ham mustaqil tekshiradi. Mijoz davom ettirishda mavjud bo‘laklarni tanlangan fayl bilan solishtirishi kerak.
3. Har bo‘lak uchun `PUT /api/uploads/ID/parts/0` yuboring. Headerlar:

   ```http
   Authorization: Bearer orb_...
   Content-Type: application/octet-stream
   Content-Length: 4194304
   X-Chunk-SHA256: <shu bo‘lakning 64 belgili SHA-256 qiymati>
   ```

4. Oxirgi bo‘lak kichikroq bo‘lishi mumkin. Noto‘g‘ri hajm yoki xesh qabul qilinmaydi. Bo‘lakni qayta yuborish o‘sha raqamdagi bo‘lakni yangilaydi.
5. Barcha bo‘laklar kelgach `POST /api/uploads/ID/complete`.
6. `GET /api/uploads/ID` orqali holatni tekshiring. `completing` → `complete`; javobda `object_id` va `version_id` bo‘ladi. Server yuklama bilan band bo‘lsa `429`, yetishmagan bo‘lak bo‘lsa `409`.
7. Buzilgan disk bo‘lagi aniqlansa, u bo‘lak jadvalidan chiqariladi va holat `uploading` ga qaytadi. Xatoni o‘qing, statusni qayta olib, yetishmagan bo‘lakni yuboring.
8. Nol baytli faylda bo‘lak yubormang; init → complete yetadi.

Tayyor faylni `GET /api/objects/OBJECT_ID/download` bilan oling. `ETag` — SHA-256 hex qiymati qo‘shtirnoq ichida. `Range: bytes=0-1023` birinchi 1024 baytni qaytaradi.

## Xatolar

```json
{"error":"Tushunarli xabar","code":"REQUEST_ERROR"}
```

| Status | Ma’nosi |
| --- | --- |
| 400 / 415 | Noto‘g‘ri ma’lumot yoki Content-Type |
| 401 / 403 | Login, API ruxsati, CSRF yoki origin xatosi |
| 404 | Obyekt mavjud emas yoki havola muddati tugagan |
| 409 | Hozirgi holat bilan to‘qnashuv, bo‘lak yetishmasligi, bo‘sh bo‘lmagan bucket |
| 413 | So‘rov juda katta |
| 416 | Range noto‘g‘ri |
| 422 | Bo‘lak SHA-256 qiymati mos emas |
| 429 | Parallel ishlar/kirish urinishlari limiti; qayta urinishdan avval kuting |
| 507 | Disk yoki saqlash kvotasi yetarli emas |
| 500 / 503 | Server xatosi, mavjud bo‘lmagan blob yoki vaqtinchalik bandlik |

So‘rovlarda `X-Request-Id` javob headeri mavjud. API kalitlarni kodga yozib commit qilmang. `GET /api/system` dagi 5xx hisobiga ataylab qaytarilgan `507` kvota xatolari ham kiradi.


## v2: foydalanuvchilar va billing

Barcha fayl, bucket, ulashish, upload va API kaliti so‘rovlari autentifikatsiyalangan hisob doirasida ishlaydi. Boshqa hisob identifikatori bilan murojaat 404 beradi. Admin ham fayl API orqali faqat o‘z fayllarini ko‘radi. Ochiq `/s/:token` havolasi maxsus berilgan vaqtinchalik ruxsat bo‘lib qoladi.

| Usul va yo‘l | Vazifa |
|---|---|
| GET /api/plans | Ochiq tariflar ro‘yxati, serverdagi narxlar |
| POST /api/register | username, password, full_name, email, phone, plan_id, accept_terms:true |
| GET /api/billing | Joriy tarif, expiry, ishlatilgan/band xotira, to‘lov ko‘rsatmasi, oxirgi 100 ariza |
| POST /api/billing/orders | plan_id bilan ariza; miqdor/narxni server belgilaydi |
| POST /api/billing/orders/:id/submit | reference bilan tekshiruvga yuborish |
| POST /api/billing/orders/:id/cancel | Ochiq arizani bekor qilish; JSON {} |
| GET /api/admin/orders?status=submitted&page=1 | Admin: holat bo‘yicha 30 tadan arizalar |
| GET /api/admin/users?page=1 | Admin: 30 tadan hisob, tarif va ishlatilgan xotira |
| POST /api/admin/orders/:id/approve | Admin: payment_verified:true, transaction_id, note (ixtiyoriy) |
| POST /api/admin/orders/:id/reject | Admin: note majburiy |

Billing va admin endpointlari cookie sessiyasini talab qiladi; API bearer kaliti qabul qilinmaydi. Mutatsiyalar `X-CSRF-Token` talab qiladi. `/api/register` birinchi admin yaratilgandan keyin ochiladi; rolni mijoz belgilamaydi. Ro‘yxatdan o‘tish va login scrypt ishlarini bir vaqtda uchtagacha cheklaydi, xato urinishlar IP bo‘yicha cheklanadi.

Holatlar: `pending` → `submitted` → `approved` yoki `rejected`; ochiq ariza `cancelled` bo‘lishi mumkin. `approved` arizani qayta approve qilish idempotent. `transaction_id` bir valyuta doirasida yagona. Tasdiq, receipt va obunani yangilash bitta SQLite tranzaksiyasida bajariladi. Narxlar serverdan olinadi; mijoz yuborgan amount/quota/role e’tiborga olinmaydi.

Hisob kvotasi har so‘rovda expiry asosida hisoblanadi. Upload boshlashda, bo‘lak qabul qilish oldidan va yakuniy versiya yozilishida tekshiriladi. Kvotadan oshish: HTTP 507, `QUOTA_EXCEEDED`. Muddati tugagan fayllar o‘chirilmaydi. Administrator uchun `/api/system` to‘liq server holatini, mijozga esa faqat versiya, shaxsiy kvota, fayl va bo‘lak limitlarini beradi.
