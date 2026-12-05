# Squadle — תיאום מפגשים בין חברים

אפליקציית ווב מותאמת לנייד, שבה קבוצת חברים מתאמת מפגשים בלי שרשור וואטסאפ.
כל אחד מסמן מתי הוא פנוי, והאפליקציה מראה מתי הכי הרבה אנשים פנויים.

**טכנולוגיה:** Next.js 16 (App Router) · Supabase (PostgreSQL, Auth, Storage) · Tailwind CSS 4.
מובייל קודם. **הממשק כולו באנגלית**, לפי הנחיות המותג (החלטה שגוברת על דרישת העברית שבמסמך האפיון). התאריכים בפורמט ישראלי dd/mm/yyyy.

## מותג
לפי Squadle Brand Guidelines v1:
- `public/squadle-logo-tagline.svg`: הלוגו הראשי עם הסלוגן (מסכי התחברות והזמנה). `public/squadle-logo.svg`: הלוגו בלי הסלוגן, למקומות צפופים. שניהם תמיד על רקע Navy. `public/squadle-app-icon.svg` ו-`src/app/icon.svg`: אייקון האפליקציה.
- `src/app/globals.css`: טוקני העיצוב (`--sq-*`) והמחלקות `sq-btn`, `sq-card`, `sq-tag`, `sq-field`, `sq-title`.
- `src/lib/brand.ts`: הצבעים לשימוש בקוד, ו-`friendColor(index)` לצבע הקבוע של כל חבר.
- גופנים: Bagel Fat One לכותרות מסך בלבד, ו-Figtree לכל השאר.

## מצב הבנייה (סעיף 8 באפיון)

| שלב | תוכן | מצב |
|---|---|---|
| 1 | תשתית: בסיס נתונים לפי ה-DSD, התחברות ופרופיל (F1–F2) | ✅ |
| 2 | חברים (F3–F6) | ✅ |
| 3 | קבוצות (F7–F10) | ⏳ |
| 4 | תיאום ומפת חפיפות (F11–F15) | ⏳ |
| 5 | מפגשים ואישורי הגעה (F22–F25) | ⏳ |
| 6 | חלונות פנויים (F16–F21) | ⏳ |
| 7 | תמונות, אלבום והיסטוריה (F26–F28) | ⏳ |
| 8 | נתוני דמו וליטוש | ⏳ |

## מבנה

```
supabase/migrations/
  …0001_schema.sql   13 הטבלאות מה-DSD, מפתחות, אילוצי UNIQUE ו-CHECK
  …0002_rules.sql    הכללים העסקיים מסעיף 6 (טריגרים) ופונקציות עזר להרשאות
  …0003_rls.sql      Row Level Security לכל טבלה (טבלת התפקידים מסעיף 2)
  …0004_storage.sql  באקט avatars לתמונות פרופיל
  …0005_friends.sql  חיפוש משתמשים, שליחת בקשת חברות ותצוגת הזמנה (שלב 2)
supabase/tests/      בדיקות לכללים ול-RLS
src/proxy.ts         מרענן את הסשן ומפנה אורחים למסך ההתחברות
src/app/(auth)/      התחברות והרשמה
src/app/(app)/       המסכים של משתמש מחובר: Home · Who's free · Groups · History · Profile
```

### החלטות ששונו או נוספו ביחס ל-DSD
- `USERS.user_id` הוא `uuid` ולא `int`, כי הוא חייב להיות זהה למזהה של `auth.users` ב-Supabase. שאר המפתחות הם `bigint identity`.
- ערכי הסטטוסים נשמרים כקודים (`pending`, `accepted`…) עם CHECK, והתוויות שמוצגות בממשק נמצאות ב-`src/lib/types.ts`.
- "התקיים" של מפגש מחושב מהתאריך (`meeting_has_happened`), כך שלא צריך משימה מתוזמנת.
- אישור בקשה לחלון (`approved`) אפשרי רק דרך פונקציה אטומית שתיבנה בשלב 6. עדכון ישיר נחסם.
- מפגש חייב לפחות 2 משתתפים. זה נבדק בסוף הטרנזקציה, ולכן מפגש נוצר יחד עם המשתתפים שלו.
- פונקציות העזר להרשאות (`are_friends`, `is_group_member`…) נמצאות בסכמה `private`, שלא נחשפת ב-API. כך אי אפשר לשאול דרכן על קשרים בין משתמשים אחרים.

### חברים (שלב 2)
- חיפוש לפי שם או לפי אימייל מדויק. האימייל מוצג בתוצאה רק כשחיפשו אותו.
- אם הצד השני כבר שלח לך בקשה, לחיצה על Add מאשרת אותה מיד.
- בקשה שנדחתה ממשיכה להופיע אצל השולח כ-Requested, כדי שלא יוכל לשלוח שוב ושוב. מי שדחה יכול להוסיף אחר כך.
- קישור ההזמנה (`/invite/<user_id>`) נשלח בוואטסאפ. אורח רואה רק שם פרטי ותמונה, נרשם, וחוזר לקישור כדי להוסיף את מי שהזמין אותו.

## הרצה מקומית

דרישות: Node 20 ומעלה, ו-Docker (בשביל Supabase המקומי).

```bash
npm install
```

```bash
npx supabase start
```

הפקודה מריצה את כל המיגרציות ומדפיסה `API_URL` ו-`PUBLISHABLE_KEY`. העתיקו את `.env.example` ל-`.env.local` ומלאו את הערכים:

```bash
cp .env.example .env.local
```

```bash
npm run dev
```

האפליקציה עולה בכתובת http://localhost:3000. במצב מקומי אין צורך באימות מייל. מיילים שנשלחים מופיעים ב-Mailpit בכתובת http://127.0.0.1:54324.

## פרויקט Supabase בענן

1. יוצרים פרויקט ב-supabase.com.
2. מריצים את המיגרציות: `npx supabase link` ואחריו `npx supabase db push`. אפשר גם להדביק את ארבעת קובצי ה-SQL לפי הסדר ב-SQL Editor.
3. ב-Authentication → URL Configuration מגדירים את Site URL, ומוסיפים `https://<הדומיין>/auth/callback` ל-Redirect URLs.
4. התחברות עם Google (לא חובה): Authentication → Providers → Google, עם Client ID ו-Secret מ-Google Cloud.
5. ממלאים את משתני הסביבה מ-`.env.example`.

## בדיקות

בדיקות הכללים וה-RLS רצות על PostgreSQL רגיל, עם סכמת auth מדומה:

```bash
createdb squadle_test
```

```bash
for f in supabase/tests/00_supabase_stub.sql supabase/migrations/*.sql supabase/tests/rules_test.sql supabase/tests/friends_test.sql; do psql -d squadle_test -f "$f"; done
```

כל שורה שמסומנת `EXPECT ERR` צריכה להיכשל עם הודעת השגיאה המתאימה.
