# آلية إرسال الطلب (السلة) عبر واتساب

هذا الملف موجّه لأي مبرمج يحتاج يفهم أو يعدّل طريقة إرسال طلب الزبون من موقع المنيو إلى واتساب المطعم. فيه شرح للتدفق الكامل، الملفات المسؤولة، وطريقتي الإرسال المتوفرتين.

## الفكرة العامة

الزبون يتصفح المنيو، يضيف أطباق إلى "السلة" (state محلي في المتصفح)، ثم يضغط زر التأكيد. عند التأكيد، يتولّد نص رسالة واحدة تلخّص الطلب (الأصناف + الكميات + الأسعار + الإجمالي)، وتُرسل هذه الرسالة لواتساب المطعم بإحدى طريقتين:

1. **الإرسال اليدوي (wa.me link)** — الطريقة الافتراضية، تعمل دائماً بدون أي إعداد خارجي.
2. **الإرسال التلقائي (WhatsApp Business Cloud API)** — طريقة اختيارية، تحتاج حساب Meta Business مُفعّل، وتُرسل الرسالة من السيرفر مباشرة بدون أي تدخل من الزبون.

كلا الطريقتين تستخدمان نفس دالة بناء النص (`buildCartMessage`)، فالفرق الوحيد هو **كيف توصل الرسالة لواتساب**، وليس **شكل الرسالة نفسها**.

## خريطة الملفات

| الملف | الدور |
|---|---|
| `src/context/CartContext.tsx` | حالة السلة (React Context): الأصناف، الكميات، الإضافة/الحذف/التعديل. محفوظة في `localStorage` حتى تصمد أمام تحديث الصفحة. |
| `src/lib/whatsapp.ts` | المنطق المشترك: أرقام المطعم (`WHATSAPP_CONTACTS`)، بناء رابط `wa.me` (`buildWhatsappUrl`)، بناء رابط الموقع الجغرافي (`buildLocationUrl`)، وبناء نص رسالة الطلب (`buildCartMessage`). |
| `src/components/WhatsAppOrderLinks.tsx` | زرّان خضراوان (رقم المطعم الأول والثاني)، كل واحد `<a href="wa.me/...">`. تأخذ `message` جاهزة وتبنى الروابط منها. |
| `src/components/CartDrawer.tsx` | واجهة السلة (تفتح من الزر العائم). فيها تجميع الرسالة النهائية، خيار إرفاق الموقع الجغرافي، وزر الإرسال التلقائي (إن كان مفعّلاً) بالإضافة لأزرار `WhatsAppOrderLinks`. |
| `src/app/api/whatsapp/send/route.ts` | نقطة API على السيرفر، فيها منطق الإرسال التلقائي عبر Cloud API. `GET` يرجع هل الإعداد موجود، `POST` يرسل الرسالة فعلياً. |

## بناء نص الرسالة — `buildCartMessage`

```ts
// src/lib/whatsapp.ts
export function buildCartMessage(items: CartItem[], siteName: string, locationUrl?: string) {
  const lines = items.map(
    (item, index) =>
      `${index + 1}. ${item.name} × ${item.quantity} - ${formatPrice(item.price * item.quantity)} ${CURRENCY_LABEL}`
  );
  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

  return [
    `مرحباً، أريد تقديم الطلب التالي من منيو ${siteName}:`,
    "",
    ...lines,
    "",
    `الإجمالي: ${formatPrice(total)} ${CURRENCY_LABEL}`,
    ...(locationUrl ? ["", `موقعي على الخريطة: ${locationUrl}`] : []),
  ].join("\n");
}
```

تاخذ مصفوفة أصناف السلة (`CartItem[]` من `CartContext`) واسم المطعم، وترجع نص عادي (plain text) جاهز للإرسال. `locationUrl` اختياري (رابط Google Maps) يُضاف بالآخر فقط إذا الزبون وافق على مشاركة موقعه.

مثال على النص الناتج:

```
مرحباً، أريد تقديم الطلب التالي من منيو خان الجمر:

1. اورفا × 2 - 14,500 د.ع
2. تكة لحم × 1 - 8,750 د.ع

الإجمالي: 23,250 د.ع

موقعي على الخريطة: https://www.google.com/maps?q=33.3152,44.3661
```

## الطريقة ١: الإرسال اليدوي (wa.me)

هذا هو الأساس، ويعمل دائماً بدون أي إعداد:

```ts
// src/lib/whatsapp.ts
export function buildWhatsappUrl(phone: string, message: string) {
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
```

- `phone` بصيغة دولية بدون `+` وبدون الصفر الأول (مثال: `9647705050381`).
- رابط `wa.me/<phone>?text=<encoded message>` يفتح تطبيق واتساب (أو واتساب ويب) مع الرقم والرسالة جاهزين، لكن **الزبون لازم يضغط "إرسال" بنفسه** داخل واتساب — هذا قيد من واتساب نفسه على أي رابط `wa.me`، مو شي نقدر نتجاوزه برمجياً.
- `WhatsAppOrderLinks.tsx` يعرض زرّين (رقمي المطعم من `WHATSAPP_CONTACTS`)، كل واحد رابط `<a>` بهذا الشكل، يفتح بـ `target="_blank"`.
- بعد ما الزبون يضغط أي من الزرّين، `CartDrawer` يستدعي `onLinkClick` اللي يفرّغ السلة (`clear()`) ويسكر النافذة — بافتراض إن الزبون راح يكمل الإرسال من واتساب.

## الطريقة ٢: الإرسال التلقائي (WhatsApp Business Cloud API)

هذي طريقة اختيارية تلغي الحاجة لضغطة "إرسال" من الزبون، لكنها تتطلب **حساب WhatsApp Business Platform رسمي من Meta** مربوط برقم المطعم — هذا شرط خارج نطاق الكود، لازم يُعمل من لوحة Meta for Developers.

### كيف تشتغل

`src/app/api/whatsapp/send/route.ts`:

```ts
function getConfig() {
  const token = process.env.WHATSAPP_CLOUD_API_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const recipients = process.env.WHATSAPP_RECIPIENT_NUMBERS;
  if (!token || !phoneNumberId || !recipients) return null;
  // ...يرجع null إذا أي متغيّر ناقص
}

export async function GET() {
  return NextResponse.json({ configured: Boolean(getConfig()) });
}

export async function POST(request: NextRequest) {
  const config = getConfig();
  if (!config) return NextResponse.json({ configured: false });

  const { message } = await request.json();
  // يرسل POST لكل رقم بـ config.recipients عبر Graph API الرسمي من ميتا
  await fetch(`https://graph.facebook.com/v21.0/${config.phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to, // كل رقم من config.recipients
      type: "text",
      text: { body: message },
    }),
  });
  // ...يرجع { sent: true } أو { sent: false, error } حسب نتيجة الطلب
}
```

- `GET /api/whatsapp/send` يفحص بس وجود متغيرات البيئة الثلاثة، ما يسوي أي طلب خارجي.
- `POST /api/whatsapp/send` هو اللي يرسل فعلياً، لكل رقم بقائمة `WHATSAPP_RECIPIENT_NUMBERS` (ممكن أكثر من رقم بنفس الوقت).
- الرد دايماً JSON مهيكل (`configured`, `sent`, `error`) — ما يرمي استثناء (exception) غير متوقع، حتى لو فشل الاتصال بميتا، عشان الواجهة تقدر تتعامل مع الفشل بهدوء وترجع للطريقة اليدوية.

### جهة الواجهة — `CartDrawer.tsx`

```ts
useEffect(() => {
  fetch("/api/whatsapp/send")
    .then((res) => res.json())
    .then((data) => setAutoSendAvailable(Boolean(data?.configured)))
    .catch(() => setAutoSendAvailable(false));
}, []);
```

عند فتح السلة، تتفحص `GET /api/whatsapp/send` مرة وحدة:
- إذا `configured: false` (الإعداد مو موجود) → **ما يظهر أي زر جديد إطلاقاً**، السلة تشتغل بنفس الشكل القديم (الطريقة ١ بس).
- إذا `configured: true` → يظهر زر إضافي "تأكيد الطلب (إرسال تلقائي)" فوق أزرار واتساب اليدوية.

عند الضغط على زر الإرسال التلقائي:
```ts
async function handleAutoSend() {
  setAutoSendStatus("sending");
  const message = buildCartMessage(items, siteName, locationUrl ?? undefined);
  const res = await fetch("/api/whatsapp/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message }),
  });
  const data = await res.json();
  if (res.ok && data.sent) {
    setAutoSendStatus("sent");
    clear();
    setTimeout(onClose, 1500);
  } else {
    setAutoSendStatus("error"); // أزرار واتساب اليدوية تضل ظاهرة كبديل
  }
}
```

لو فشل الإرسال (رقم خطأ، تجاوز وقت المحادثة المسموح به بميتا، توكن منتهي...)، يظهر نص خطأ صغير وتضل أزرار واتساب اليدوية شغالة بالأسفل كخطة بديلة — **الطريقة ١ ما تختفي أبداً**، حتى لو الطريقة ٢ مفعّلة.

### متغيرات البيئة المطلوبة (موثقة بـ `.env.example`)

```
WHATSAPP_CLOUD_API_TOKEN="<permanent System User access token>"
WHATSAPP_PHONE_NUMBER_ID="<Phone number ID من تطبيق Meta>"
WHATSAPP_RECIPIENT_NUMBERS="9647705050381,9647705050382"
```

- `WHATSAPP_CLOUD_API_TOKEN`: توكن وصول دائم (System User token)، يُولّد من Meta Business Manager.
- `WHATSAPP_PHONE_NUMBER_ID`: المعرّف الداخلي (مو رقم الهاتف نفسه) للرقم المسجّل بمنصة واتساب بزنس.
- `WHATSAPP_RECIPIENT_NUMBERS`: الأرقام اللي توصلها رسائل الطلبات (بصيغة دولية، مفصولة بفاصلة لو أكثر من رقم).

### قيود مهمة من جهة واتساب (مو من الكود)

- الرقم المربوط بـ Cloud API **ينفصل عن تطبيق واتساب العادي** على الموبايل (ما يصير يستخدم بنفس الوقت كتطبيق شخصي إلا بميزة "Coexistence" من ميتا، وهذي لها شروطها الخاصة).
- واتساب يفرض "نافذة ٢٤ ساعة": إرسال رسالة نصية حرة (زي رسالة الطلب) لرقم معيّن يتطلب إن هذا الرقم راسل رقم الـ API خلال آخر ٢٤ ساعة، وإلا الرسالة تُرفض ولازم تُستخدم "قوالب رسائل" (message templates) معتمدة مسبقاً من ميتا. هذا قيد من واتساب نفسه، مو إعداد بالكود.

## الاختبار محلياً

```bash
# فحص الإعداد (بدون متغيرات بيئة = false)
curl http://localhost:3000/api/whatsapp/send

# محاولة إرسال (تحتاج المتغيرات الثلاثة معرّفة بـ .env)
curl -X POST http://localhost:3000/api/whatsapp/send \
  -H "Content-Type: application/json" \
  -d '{"message":"رسالة تجربة"}'
```

لو حطيت قيم وهمية بالمتغيرات، الطلب يوصل فعلياً لسيرفرات ميتا ويرجع خطأ OAuth حقيقي (دليل إن شكل الطلب نفسه صحيح، والمشكلة بس بصحة التوكن).

## نقاط توسّع محتملة

- دعم "قوالب الرسائل" (message templates) لتجاوز قيد الـ ٢٤ ساعة عند أول تواصل.
- حفظ كل طلب بقاعدة البيانات (جدول `Order`) قبل إرساله لواتساب، عشان يصير فيه سجل بكل الطلبات داخل لوحة التحكم مو بس داخل واتساب.
- Webhook من ميتا يستقبل ردود المطعم أو حالة التسليم (`delivered`/`read`) ويحدّث حالة الطلب تلقائياً.
