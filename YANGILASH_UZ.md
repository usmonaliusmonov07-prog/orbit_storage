# Orbit Storage 3.0 ni o‘rnatish

## Yangi loyiha

ZIPni alohida papkaga ajrating. VS Code orqali orbit-storage papkasini oching.
Terminal: npm.cmd start
Brauzer: http://127.0.0.1:5000

Birinchi ishga tushirishda o‘zingiz uchun admin login/parol yarating. Tayyor umumiy parol yo‘q. Administrator sozlashni saytni ommaga ochishdan oldin bajaring. Chiqish tugmasidan keyin yangi mijozga tariflar ko‘rinadi.

## Mavjud loyihani yangilash

1. Serverni Ctrl+C bilan to‘xtating.
2. Butun eski loyihani, ayniqsa storage papkasi va .env faylini zaxiralang.
3. ZIPdagi dastur fayllarini loyiha papkasiga joylang. Eski storage va .env ni saqlang.
4. .env.example dagi yangi PAYMENT_RECIPIENT_NAME, PAYMENT_RECIPIENT_CARD va PAYME_* sozlamalarini o‘z .env faylingizga kiriting.
5. npm.cmd start buyrug‘ini bajaring. Billing va Payme jadvallari avtomatik qo‘shiladi. Eski foydalanuvchilar va fayllar saqlanadi.
6. Brauzerda Ctrl+F5 bosing.

Eski ochiq arizalar avvalgi narxini saqlaydi. Yangi narx kerak bo‘lsa mijoz eski arizasini bekor qilib yangi ariza ochadi. Eski USD arizasini Payme qabul qilmaydi; yangi UZS ariza ochish kerak.

## Tariflar

| Xotira | 30 kun uchun |
|---|---:|
| 5 GB | Bepul, muddatsiz |
| 10 GB | 99 000 so‘m |
| 20 GB | 199 000 so‘m |
| 50 GB | 449 000 so‘m |
| 100 GB | 849 000 so‘m |
| 200 GB | 1 599 000 so‘m |
| 500 GB | 3 499 000 so‘m |
| 1 TB (1024 GB) | 6 499 000 so‘m |

Narxlar src/billing.mjs faylidagi PLANS jadvalida. Tarif faollashgan kundan 30 kun amal qiladi; avtomatik pul yechilmaydi. Shu tarifni qayta sotib olish muddatni uzaytiradi. Kattaroq tarif yangi 30 kunlik muddat bilan boshlanadi, eski muddat uchun avtomatik pul qaytarilmaydi.

Bu limitlar foydalanuvchiga ajratilgan kvotalar. Server diski amalda yetarli bo‘lishi kerak; 1 TB tarif disk yaratib bermaydi. Obuna tugaganda limit 5 GBga qaytadi, fayllar o‘chirilmaydi.

## Payme

PAYME_SOZLASH_UZ.md ni oching. Merchant ID, maxfiy kalit va tashqi HTTPS manzil kiritilmaguncha haqiqiy to‘lov ishlamaydi. Maxfiy kalitni chatga yubormang. Sinov va jonli rejim bazalarini ajrating.

## Tekshiruv

npm.cmd test — hisoblar, fayllar, kvotalar, migratsiya va Payme holatlari.
npm.cmd run backup — zaxira olish (README_UZ.md dagi saqlash ko‘rsatmalarini ko‘ring).
