# NEXVORA — Design. Develop. Innovate.
Bilingual Next.js 15 site (`/en`, `/ar`). Full Arabic guide: `README.md`. Test status: `TEST_REPORT.md`.
موقع ثنائي اللغة. الدليل العربي الكامل في `README.md`، وحالة الاختبارات في `TEST_REPORT.md`.

## Run / التشغيل (Node.js 22.18+)
```bash
npm install        # creates package-lock.json / ينشئ ملف القفل
cp .env.example .env.local
npm run lint && npm run typecheck && npm test && npm run build && npm audit
npm start
```

## Configuration / الإعدادات
See `.env.example`. The form returns 503 until SMTP is set. النموذج لا يرسل قبل ضبط SMTP.

Distributed rate limiting needs Upstash Redis credentials; otherwise it is per instance. الحد المشترك يحتاج بيانات Upstash، وإلا فهو لكل نسخة على حدة.
