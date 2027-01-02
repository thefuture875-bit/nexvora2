# موقع NEXVORA
Design. Develop. Innovate.

موقع ثنائي اللغة (`/ar` و`/en`) مبني بـ Next.js 15 وTypeScript. الصفحات: الرئيسية، من نحن، الخدمات، الأعمال، تواصل معنا، وصفحة لكل مشروع تصوري.

## التشغيل
يتطلب Node.js 22.18 أو أحدث.
```bash
npm install
cp .env.example .env.local
npm run dev
npm run lint   # ESLint
npm run typecheck
npm test       # اختبارات نموذج التواصل
npm run build
```
بعد أول تثبيت ناجح احفظ `package-lock.json` في المستودع.

## المتغيرات
| المتغير | الاستخدام |
|---|---|
| NEXT_PUBLIC_SITE_URL | رابط الموقع (canonical وsitemap) |
| NEXT_PUBLIC_CONTACT_EMAIL | اختياري، يظهر للزوار |
| SMTP_HOST, SMTP_PORT, SMTP_SECURE | خادم البريد |
| SMTP_USER, SMTP_PASS | بيانات الدخول (سرية) |
| CONTACT_TO | البريد المستقبِل |
| CONTACT_FROM | عنوان المرسل المعتمد لدى المزوّد |

## إعداد SMTP
1. خذ البيانات من مزوّد بريدك (قد تحتاج كلمة مرور تطبيق).
2. المنفذ 587 مع `SMTP_SECURE=false`، أو 465 مع `true`.
3. أرسل رسالة تجريبية من النموذج وتأكد من وصولها.

لا تضع البادئة `NEXT_PUBLIC_` لأي سر.

## الحماية من الرسائل المزعجة
حقل مخفي، حد زمني، فحص المصدر، حد 25 كيلوبايت أثناء القراءة، و5 محاولات لكل IP كل 10 دقائق.

الحد المشترك بين نسخ Vercel يعمل فقط عند ضبط `UPSTASH_REDIS_REST_URL` و`UPSTASH_REDIS_REST_TOKEN` (أو `KV_REST_API_URL` و`KV_REST_API_TOKEN`). بدونها، أو عند تعطل Redis، يكون الحد في ذاكرة كل نسخة فقط. إنشاء قاعدة البيانات يتطلب موافقة صاحب المشروع.

## إدارة المحتوى (/admin)
لوحة واحدة لصاحب الموقع: يضيف الأعمال المنفَّذة والمفاهيم بلغتين، ويرتّبها، وينشرها أو يخفيها، ويقرر أي من موظفي الذكاء الاصطناعي يظهر في الموقع ويكتب نبذته العامة.

- الدخول: كلمة مرور واحدة. تُقرأ من `CONTENT_OWNER_PASSWORD_HASH` و`CONTENT_SESSION_SECRET`، وإن لم تُضبط تُستخدم `WORLD_OWNER_PASSWORD_HASH` و`WORLD_SESSION_SECRET` نفسها. لتوليدهما: `node --experimental-strip-types scripts/world-set-password.ts`.
- قاعدة البيانات: نفس `WORLD_DATABASE_URL` (أو `DATABASE_URL`).
- الجداول: `site_works` و`site_people`. ملف الترحيل `lib/world/migrations/0005_site_content.sql` يُطبَّق بأمر `scripts/world-migrate.ts` عند الحاجة، واللوحة تنشئ الجداول بنفسها عند أول فتح، فلا يتوقف العمل على خطوة يدوية.
- الموقع العام يقرأ من هذه الجداول، ويعود إلى المحتوى الثابت في `lib/content.ts` إذا كانت القاعدة فارغة أو غير متاحة.
- بيانات التواصل (هاتف/واتساب/عنوان) مكانها الوحيد `business` في `lib/content.ts`؛ وهي فارغة الآن ولا يظهر منها شيء.

## النشر على Vercel
1. ارفع المشروع إلى مستودع Git خاص.
2. في Vercel اختر Add New ثم Project واستورد المستودع.
3. أضف المتغيرات في Settings ثم Environment Variables.
4. انشر كمعاينة أولاً واختبر اللغتين والنموذج، ثم انقله للإنتاج.
