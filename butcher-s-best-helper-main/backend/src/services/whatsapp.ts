import { normalizePhone } from '../lib/utils.js'

interface WaSendResult {
  messageId: string | null
  success: boolean
  error?: string
}

export class WhatsAppService {
  private readonly apiUrl: string
  private readonly token: string
  private readonly phoneNumberId: string

  constructor() {
    this.token = process.env.WHATSAPP_TOKEN ?? ''
    this.phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID ?? ''
    this.apiUrl = `https://graph.facebook.com/v19.0/${this.phoneNumberId}/messages`
  }

  async sendText(phone: string, message: string): Promise<WaSendResult> {
    const normalized = normalizePhone(phone)
    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalized,
      type: 'text',
      text: { preview_url: false, body: message },
    }

    try {
      const res = await fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      })

      if (!res.ok) {
        const err = await res.json() as { error?: { message?: string } }
        return { messageId: null, success: false, error: err.error?.message ?? `HTTP ${res.status}` }
      }

      const data = await res.json() as { messages?: Array<{ id: string }> }
      return { messageId: data.messages?.[0]?.id ?? null, success: true }
    } catch (e) {
      return { messageId: null, success: false, error: e instanceof Error ? e.message : 'Erreur réseau' }
    }
  }

  personalize(template: string, customer: { full_name: string; loyalty_points: number }): string {
    return template
      .replace(/\{nom\}/gi, customer.full_name)
      .replace(/\{points\}/gi, String(customer.loyalty_points))
  }

  static waLink(phone: string, message: string): string {
    return `https://wa.me/${normalizePhone(phone).replace('+', '')}?text=${encodeURIComponent(message)}`
  }

  isConfigured(): boolean {
    return Boolean(this.token && this.phoneNumberId)
  }
}
