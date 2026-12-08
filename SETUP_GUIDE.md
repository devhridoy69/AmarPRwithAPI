# Amar Prescription — Secure API Edition (`AMPRwithAPI`)

এই প্রজেক্টে ফ্রন্টএন্ড থেকে সরাসরি Supabase-এর কোনো URL বা Key রাখা হয়নি। সব ডাটাবেস রিকোয়েস্ট আপনার নিজের **Node.js + Express Backend API** (`/api/db/query`) হয়ে যাবে—এবং এই একই কোড **Vercel** ও যেকোনো **Paid Hosting / VPS**-এ সরাসরি চলবে।

---

## ১. লোকাল কম্পিউটারে চালানোর নিয়ম
দুটি টার্মিনালে নিচের কমান্ড দুটি চালান:
1. ব্যাকএন্ড API চালু করুন:
   ```bash
   npm run dev:api
   ```
2. ফ্রন্টএন্ড চালু করুন:
   ```bash
   npm run dev
   ```
তারপর ব্রাউজারে `http://localhost:5173` ওপেন করুন। (API হেলথ চেক: `http://localhost:4000/api/health`)

---

## ২. Vercel-এ ফ্রি হোস্ট করার নিয়ম
1. এই `AMPRwithAPI` ফোল্ডারটি GitHub-এ push করে Vercel-এ Import করুন (`.env` ফাইল কখনো GitHub-এ দেবেন না)।
2. Vercel Dashboard → **Settings → Environment Variables**-এ নিচের ২টি ভেরিয়েবল যোগ করুন:
   - `SUPABASE_URL` = আপনার Supabase Project URL
   - `SUPABASE_SERVICE_ROLE_KEY` = আপনার Supabase `service_role` secret key
3. Deploy করলেই `/api/*` এবং ফ্রন্টএন্ড একসাথে লাইভ হয়ে যাবে!

---

## ৩. ভবিষ্যতে Paid Hosting / VPS-এ মুভ করার নিয়ম (Plug & Play)
1. সার্ভারে কোড আপলোড করে `.env` ফাইলে `SUPABASE_URL` ও `SUPABASE_SERVICE_ROLE_KEY` বসান।
2. নিচের কমান্ড চালান:
   ```bash
   npm install
   npm run build
   NODE_ENV=production npm run start:api
   ```
একই Node.js সার্ভার `dist/` থেকে ফ্রন্টএন্ড এবং `/api/*` থেকে ব্যাকএন্ড চালাবে।


## SMS & permanent booking codes
Run server/sql/doctor_sms_settings.sql once in the Supabase SQL Editor. It creates the server-only table doctor_sms_settings (API keys are never exposed to the browser). Then redeploy.
