import { NextResponse } from 'next/server';
import crypto from 'crypto';

const VALID_ISSUES = ['missing_item', 'incorrect_item', 'damaged_item', 'delivery_delay', 'refund_request', 'other'];

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { orderId, issueType = 'other', description = '', phone = '' } = body;

    if (!orderId || typeof orderId !== 'string') {
      return NextResponse.json({ success: false, error: 'Order reference is required.' }, { status: 400 });
    }

    if (!VALID_ISSUES.includes(issueType)) {
      return NextResponse.json({ success: false, error: 'Invalid issue type.' }, { status: 400 });
    }

    const cleanDescription = String(description).trim().slice(0, 1000);
    if (cleanDescription.length < 5) {
      return NextResponse.json(
        { success: false, error: 'Please provide a brief description of the issue.' },
        { status: 400 }
      );
    }

    const ticketId = `TKT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const whatsappMessage = encodeURIComponent(
      `Hi TRUG Support, I need help with Order ${orderId} (Ticket ${ticketId}). Issue: ${issueType.replace('_', ' ')}. Details: ${cleanDescription}`
    );

    return NextResponse.json({
      success: true,
      ticketId,
      status: 'open',
      orderId,
      issueType,
      whatsappUrl: `https://wa.me/919515803954?text=${whatsappMessage}`,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Failed to submit ticket' }, { status: 500 });
  }
}
