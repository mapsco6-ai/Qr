import { NextRequest, NextResponse } from "next/server";

const API_VERSION = "v21.0";

function getConfig() {
  const token = process.env.WHATSAPP_CLOUD_API_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const recipients = process.env.WHATSAPP_RECIPIENT_NUMBERS;
  if (!token || !phoneNumberId || !recipients) return null;

  const recipientList = recipients
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean);
  if (recipientList.length === 0) return null;

  return { token, phoneNumberId, recipients: recipientList };
}

export async function GET() {
  return NextResponse.json({ configured: Boolean(getConfig()) });
}

export async function POST(request: NextRequest) {
  const config = getConfig();
  if (!config) {
    return NextResponse.json({ configured: false });
  }

  const { message } = await request.json().catch(() => ({}) as { message?: string });
  if (typeof message !== "string" || !message.trim()) {
    return NextResponse.json({ error: "الرسالة مطلوبة" }, { status: 400 });
  }

  try {
    const responses = await Promise.all(
      config.recipients.map((to) =>
        fetch(`https://graph.facebook.com/${API_VERSION}/${config.phoneNumberId}/messages`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to,
            type: "text",
            text: { body: message },
          }),
        })
      )
    );

    const allOk = responses.every((r) => r.ok);
    if (!allOk) {
      const failures = await Promise.all(
        responses.map((r) => (r.ok ? null : r.json().catch(() => null)))
      );
      console.error("WhatsApp Cloud API send failed:", JSON.stringify(failures));
      return NextResponse.json(
        { configured: true, sent: false, error: "تعذر الإرسال التلقائي عبر واتساب" },
        { status: 502 }
      );
    }

    return NextResponse.json({ configured: true, sent: true });
  } catch (error) {
    console.error("WhatsApp Cloud API request error:", error);
    return NextResponse.json(
      { configured: true, sent: false, error: "تعذر الاتصال بواتساب" },
      { status: 502 }
    );
  }
}
