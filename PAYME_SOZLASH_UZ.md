# Payme Business ulanishi — Orbit Storage 3.0

## Xaridor oqimi

Tariflar → ro‘yxatdan o‘tish yoki kirish → to‘lov sahifasi → Payme → tasdiqlangan obuna.
Yangi hisob 5 GB bepul xotira oladi. Payme sahifasini ochish yoki undan qaytish pullik tarifni ochmaydi. Faqat maxfiy kalit bilan tasdiqlangan PerformTransaction so‘rovi xotirani oshiradi.

To‘lov oynasida Usmonali Usmonov va berilgan karta raqami ko‘rinadi. Oluvchi nomi va kartani .env orqali o‘zgartirish mumkin. Payme checkout pulni merchant kassasiga qabul qiladi; ko‘rsatilgan karta raqami pulni avtomatik shu kartaga yo‘naltirmaydi. Tushum hisobini Payme Business shartnomasi va kabinetida tekshiring.

## 1. Server va kassa

1. Saytni tashqi HTTPS manzilga joylang. 127.0.0.1 faqat o‘z kompyuteringizda ishlaydi; Payme uning callback manziliga kira olmaydi.
2. Payme Business web-kassasida Merchant API endpoint sifatida https://SIZNING-DOMEN/api/payme ni kiriting.
3. Buyurtma identifikatori uchun account maydoni **order_id**, turi matn/string bo‘lsin. UUID qiymati sayt tomonidan beriladi.
4. Kassa Merchant ID va tegishli test kalitini oling. Login kassangizga boshqacha berilmagan bo‘lsa Paycom.
5. .env.example nusxasini .env nomida saqlang. Maxfiy kalitni faqat serverdagi faylga kiriting.

```dotenv
HOST=127.0.0.1
PORT=5000
APP_ORIGIN=https://storage.example.uz
COOKIE_SECURE=1
DATA_DIR=./storage-sandbox
PAYME_MERCHANT_ID=KASSANGIZ_ID
PAYME_KEY=KASSANGIZ_TEST_KALITI
PAYME_LOGIN=Paycom
PAYME_TEST_MODE=1
```

Reverse proxy HTTPSni yakunlab, Host sarlavhasini asl domen bilan serverga yetkazsin. Misol: Nginx proxy_set_header Host $host; proxy_pass http://127.0.0.1:5000; .env dagi APP_ORIGIN oxiriga slash qo‘ymang.

## 2. Sinov

Serverni npm.cmd start bilan boshlang. Avval administratorni yarating, so‘ng tizimdan chiqib test mijozni ro‘yxatdan o‘tkazing. Pullik tarifni tanlab, summani tekshiring va Payme tugmasini bosing. Summa tarif narxiga teng bo‘lishi shart; server uni tiyin ko‘rinishida yuboradi.

Payme sandbox tekshiruvlarini o‘tkazing: CheckPerformTransaction, CreateTransaction, PerformTransaction, CheckTransaction, CancelTransaction va GetStatement. SetFiscalData ham alohida PERFORM/CANCEL kvitansiyalarini saqlaydi. Kassa fiskalizatsiya uchun items, IKPU yoki boshqa xizmat rekvizitlarini talab qilsa, ularni Payme bilan kelishib qo‘shimcha sozlang; bu paket biznesingiz uchun fiskal moslik sertifikati emas.

Ichki testlar: npm.cmd test. Ular sun’iy so‘rovlar bilan ishlaydi va haqiqiy pul yechmaydi. Haqiqiy Payme sandbox sertifikatsiyasini almashtirmaydi.

## 3. Jonli rejim

Sandbox va haqiqiy hisoblar uchun **alohida DATA_DIR** ishlating. Sinovda olingan obunalarni jonli bazaga ko‘chirmang.

Payme sinovlari o‘tgach .env dagi PAYME_KEY ni jonli kassa kalitiga almashtiring, PAYME_TEST_MODE=0, COOKIE_SECURE=1 va HTTPS APP_ORIGIN ni tekshiring; serverni qayta boshlang. Qaysi kalitligini chatda yuborish shart emas.

## To‘lovlar va admin

Billing boshqaruvi faqat administratorga ko‘rinadi. Unda mijozlar, xotira limiti, barcha arizalar va to‘lov holati ko‘rinadi. Payme to‘lovi avtomatik tasdiqlanadi. Qaytgan so‘rov obunani ikki marta uzaytirmaydi. Tasdiqlanmagan tranzaksiya 12 soatdan keyin bekor hisoblanadi.

Payme kabinetidan bekor qilingan to‘lov callback orqali obunadan chiqariladi; keyingi haqiqiy to‘lovlar saqlanadi. Fayllar o‘chirilmaydi, limit oshgan bo‘lsa yangi yuklash cheklanadi. To‘lovni qaytarish Payme kabinetida bajariladi, bu admin oynasi pulni qaytarish buyruqlarini yubormaydi.

Ixtiyoriy qo‘lda bank to‘lovi PAYMENT_INSTRUCTIONS bilan yoqiladi. Admin bankdagi haqiqiy tushumni tekshirib noyob tranzaksiya raqamini kiritadi. Rasm yoki foydalanuvchi yuborgan izohning o‘zi tasdiq emas. Boshlangan Payme tranzaksiyasini qo‘lda tasdiqlash/rad etish bloklanadi.

## Rasmiy hujjatlar

- https://developer.help.paycom.uz/initsializatsiya-platezhey/otpravka-cheka-po-metodu-get/
- https://developer.help.paycom.uz/metody-merchant-api/createtransaction/
- https://developer.help.paycom.uz/metody-merchant-api/performtransaction/
- https://developer.help.paycom.uz/metody-merchant-api/canceltransaction/
- https://developer.help.paycom.uz/metody-merchant-api/getstatement/
