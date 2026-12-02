# Integration stubs (roadmap)

Wire real services here as you validate each product:

| Area | Env vars (examples) | Notes |
|------|---------------------|--------|
| LLM | `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` | Replace canned replies in chatbot variant. |
| WhatsApp | `WHATSAPP_BUSINESS_TOKEN` | Outbound messaging for commerce / support ideas. |
| Payments | `STRIPE_SECRET_KEY`, `RAZORPAY_KEY_ID` | Fintech ideas. |
| OCR | `GOOGLE_CLOUD_VISION` or similar | Invoice / document ideas. |

Keep secrets in `.env` (never commit). Add server-side clients only.
