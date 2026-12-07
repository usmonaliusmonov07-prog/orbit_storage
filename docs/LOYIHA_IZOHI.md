# Server yaratish: S3 modeliga o‘xshash obyekt saqlash tizimi

## Ustozga qisqa tushuntirish

“Men Orbit Storage nomli obyekt saqlash serverini yaratdim. Fayllar bucketlarga ajratiladi. Har bir faylning key qiymati, hajmi, turi, SHA-256 tekshiruv qiymati va versiyalari mavjud. Brauzer boshqaruv paneli serverning REST API’siga murojaat qiladi. Fayllar diskda, metadata esa SQLite bazasida saqlanadi. Katta fayl 4 MiB bo‘laklarga ajratilib yuboriladi; uzilgan yuklash davom ettiriladi. Tayyorlash alohida worker threadda bajariladi. Fayllarni yopiq saqlash, vaqtinchalik havola berish, versiyani tiklash va savatchadan qaytarish mumkin.”

## S3 bilan o‘xshashlik

| S3 tushunchasi | Loyihadagi amalga oshirilishi |
| --- | --- |
| Bucket | Fayllar guruhlanadigan mantiqiy konteyner |
| Object key | `hujjatlar/hisobot.pdf` kabi noyob nom/yo‘l |
| Object data | Diskdagi UUID nomli blob |
| Metadata | Hajm, MIME turi, SHA-256, sana, joriy versiya |
| Multipart upload g‘oyasi | Alohida raqamli bo‘laklar, tekshiruv, yakuniy birlashtirish |
| Versioning | Bir xil key uchun oldingi nusxalarni saqlash |
| Private access | Login yoki API token bilan kirish |
| Vaqtinchalik kirish | Bazada xeshi saqlanadigan, muddati cheklangan tasodifiy havola |

Havolalar AWS presigned URL formatida emas; bo‘lakli yuklash ham AWS Multipart Upload API bilan aynan bir xil emas. Tizim **S3 uslubidagi model**, AWS servisi emas.

## Arxitektura

```mermaid
flowchart TD
  U["Brauzer paneli yoki REST mijoz"] --> A["Node.js HTTP server"]
  A --> V["Kirish va validatsiya"]
  V --> M["SQLite metadata"]
  V --> P["Diskdagi yuklash bo‘laklari"]
  P --> W["Worker: tekshirish va birlashtirish"]
  W --> B["Diskdagi tayyor bloblar"]
  W --> M
  B --> A
```

SQLite jadval aloqalari: bucket → objects → versions; uploads → parts; shares → versions. Sessions foydalanuvchiga bog‘lanadi. Foreign key’lar yoqilgan. Metadata o‘zgarishlari tranzaksiyada bajariladi.

## Fayl yuklanganda nima sodir bo‘ladi?

1. Mijoz fayl nomi, hajmi va fingerprint yuboradi.
2. Server bucket, ruxsat, kvota va diskdagi bo‘sh joyni tekshiradi.
3. Server yuklash uchun UUID beradi. Mijoz 4 MiB dan bo‘laklaydi.
4. Har bo‘lak SHA-256 bilan yuboriladi. Server hajm va xesh mosligini tekshiradi.
5. Barcha bo‘laklar kelmaguncha fayl obyektlar ro‘yxatiga chiqmaydi.
6. Worker bo‘laklarni diskdan oqimda o‘qiydi, qayta tekshiradi, yakuniy faylni yig‘adi va diskka yozishni sinxronlashtiradi.
7. Yakuniy blob tayyor bo‘lgach, metadata tranzaksiyada saqlanadi va joriy versiya yangilanadi.
8. Vaqtinchalik bo‘laklar tozalanadi. Brauzer “Muvaffaqiyatli saqlandi” natijasini ko‘rsatadi.

## Qotishni kamaytirish uchun qilingan ishlar

- Butun katta fayl bir yo‘la RAMga yuklanmaydi. Download oqim orqali, upload cheklangan bo‘laklar orqali ishlaydi.
- Birlashtirish va SHA-256 hisobining katta qismi alohida worker threadda bajariladi.
- Brauzer 2 ta faylni parallel yuboradi; server resurslarni cheklaydi va band bo‘lsa `429` qaytaradi.
- Yuklash retry va pauza/davom ettirish bilan boshqariladi.
- Katalog 25 tadan ko‘rsatiladi. Qidiruvda input har gal qayta yaratilmaydi, fokus saqlanadi.
- SQLite WAL rejimi va qisqa tranzaksiyalar ishlatiladi; tayyor fayl ko‘rinishi atomar metadata yangilanishiga bog‘langan.
- Disk kvotasi va bo‘sh joy yuklashdan oldin tekshiriladi.

Bu yechim yuklamani boshqaradi, ammo cheksiz tezlik yoki nosozliksiz ishlash kafolati emas. SQLite sinxron so‘rovlar bilan ishlaydi va bitta kompyuter resurslariga bog‘liq.

## Himoya

Parol uchun scrypt; sessiya va API tokenlari bazada SHA-256 xeshi bilan saqlanadi. Brauzer so‘rovlari CSRF token, SameSite cookie va origin/Host tekshiruvidan o‘tadi. SQL so‘rovlari parametrlashtirilgan. Fayl nomidan disk yo‘li yasalmaydi. Yuklangan HTML/SVG fayl skriptlari shu origin’da ishga tushirilmaydi: preview faqat belgilangan rasmlar/PDF uchun, qolganlari attachment.

Diskdagi ma’lumotlar ushbu ilova tomonidan shifrlanmaydi. Operatsion tizim fayl ruxsatlari va server administratorining himoyasi ham zarur. Audit jurnali o‘zgarmas yoki tashqi sertifikatlangan jurnal emas.

## Taqdimot uchun 5 daqiqalik namoyish

1. Terminalda `npm.cmd start`, boshqaruv panelini ochish.
2. `loyiha-hujjatlari` bucketini yaratish.
3. Bitta matn faylini yuklash; hajmi va SHA-256 qiymatini ko‘rsatish.
4. Faylni o‘zgartirib aynan shu nom bilan yuklash; v1 va v2 ni ko‘rsatish.
5. Eski versiyani tiklash va qayta yuklab olish.
6. Bir soatlik havola yaratish; so‘ng uni bekor qilish.
7. Faylni savatchaga o‘tkazish va qayta tiklash.
8. **Sozlamalar** va **Faoliyat tarixi** ni ko‘rsatish.
9. Alohida terminalda `npm test` natijasini ko‘rsatish. Testlar vaqtinchalik alohida bazada ishlaydi, asosiy fayllarni o‘zgartirmaydi.

## Texnik manbalar

- [AWS: Amazon S3 va obyekt saqlash modeli](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html)
- [Node.js: SQLite](https://nodejs.org/api/sqlite.html)
- [Node.js: Stream API](https://nodejs.org/api/stream.html)
- [Node.js: Crypto API](https://nodejs.org/api/crypto.html)

Manbalar model va standart API’larni tushunish uchun; ushbu loyihaning ishlash natijasi o‘z testlari bilan tekshiriladi.


## 3.0: billing va Payme modeli

Foydalanuvchi tarifni tanlab, shaxsiy ma’lumotlarini kiritadi. Server parolni scrypt bilan xeshlaydi. Bucket egasi orqali obyektlar va uploadlar ajratiladi; API kalit va audit yozuvlari ham foydalanuvchiga bog‘langan.

subscriptions joriy tarif va tugash sanasini, billing_orders esa xarid paytidagi narx, hajm va muddatni saqlaydi. payme_checkouts hisob raqami va tiyin summasini, payme_transactions to‘lov holatlarini saqlaydi. Payme so‘rovi maxfiy kalit orqali tekshiriladi. CreateTransaction to‘lovni band qiladi, PerformTransaction bitta SQLite tranzaksiyasida obuna va buyurtmani tasdiqlaydi. Takroriy so‘rovlar avvalgi natijani qaytaradi.

CancelTransaction tasdiqlangan to‘lovni bekor qilsa obuna qolgan haqiqiy xaridlardan qayta hisoblanadi. GetStatement vaqt oralig‘idagi operatsiyalarni qaytaradi. SetFiscalData chek ma’lumotlarini saqlaydi. Administrator mijozlar va to‘lovlarni ko‘radi, ixtiyoriy qo‘lda bank to‘lovini tasdiqlaydi.

Xotira hisobi: barcha fayl versiyalari va faol upload rezervlari. Obuna tugaganda 5 GBga qaytadi, fayllar saqlanadi. Migratsiya eski fayllarni o‘chirmay qo‘shimcha jadvallar yaratadi.
