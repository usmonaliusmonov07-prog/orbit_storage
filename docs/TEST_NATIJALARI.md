# Orbit Storage 3.0 — tekshiruv

2026-12-04: Node.js v26.13.0, Windows muhitida npm.cmd test: 34 ta test o‘tdi, 0 ta xato.

Tekshirildi:
- Ro‘yxatdan o‘tish, admin huquqi, scrypt, CSRF va foydalanuvchilar fayllarining ajratilishi.
- 5 GB bepul limit va UZS narxlar; tarif muddati, upload rezervlari, eski bazadan migratsiya.
- Checkout summasi, buyurtma egasi, tiyin konversiyasi; yo‘naltirishning o‘zi kvota bermasligi.
- Payme autentifikatsiyasi, soxta summa/ariza, takroriy so‘rovlar, parallel qo‘lda o‘zgartirishni bloklash.
- Tranzaksiya yaratish/tasdiqlash/bekor qilish, 12 soat timeout, qayta urinish.
- Refunddan keyin keyingi to‘lovni saqlash, interval bo‘yicha statement, fiskal chek saqlash, restartdan keyin holat.
- Sandbox va jonli buyurtmalarni ajratish, noto‘g‘ri JSON/RPC so‘rovlari.
- Bo‘lakli upload, SHA-256, versiyalar, yuklab olish, ulashish, zaxira jarayoniga tegishli mavjud testlar.

Mahalliy yuklama sinovi: 2 × 12 MiB upload bilan birga 120 ta health so‘rovi; oxirgi yugurishda p95 19.6 ms, eng kattasi 37.3 ms. Bu serveringizning barcha yuklamalari uchun kafolat emas.

Chegaralar: haqiqiy merchant kaliti va HTTPS domen kiritilmagan. Payme tashqi sandbox sertifikatsiyasi yoki haqiqiy pul to‘lovi bajarilmadi. Ushbu muhitda brauzer boshqaruvi mavjud bo‘lmagani uchun yangi checkoutning vizual brauzer sinovi bajarilmadi; JavaScript sintaksisi va backend oqimi tekshirildi. 1 TB fizik yuklash va uzoq muddatli ishlab chiqarish yuklamasi sinalmadi.
