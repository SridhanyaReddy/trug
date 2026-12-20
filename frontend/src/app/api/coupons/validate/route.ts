import { NextResponse } from 'next/server';

interface CouponRule {
  code: string;
  type: 'percent' | 'fixed';
  value: number;
  minOrder: number;
  maxDiscount?: number;
  description: string;
}

const ACTIVE_COUPONS: CouponRule[] = [
  {
    code: 'TRUG10',
    type: 'percent',
    value: 10,
    minOrder: 199,
    maxDiscount: 75,
    description: '10% off up to ₹75 on orders above ₹199',
  },
  {
    code: 'FRESH50',
    type: 'fixed',
    value: 50,
    minOrder: 399,
    description: 'Flat ₹50 off on orders above ₹399',
  },
  {
    code: 'WELCOME25',
    type: 'fixed',
    value: 25,
    minOrder: 149,
    description: 'Flat ₹25 off on your first neighbourhood order',
  },
];

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const rawCode = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    const subtotal = Number(body.subtotal) || 0;

    if (!rawCode) {
      return NextResponse.json({ success: false, error: 'Please enter a coupon code.' }, { status: 400 });
    }

    if (subtotal <= 0) {
      return NextResponse.json({ success: false, error: 'Cart subtotal must be greater than ₹0.' }, { status: 400 });
    }

    const rule = ACTIVE_COUPONS.find((c) => c.code === rawCode);
    if (!rule) {
      return NextResponse.json({ success: false, error: 'Invalid or expired coupon code.' }, { status: 404 });
    }

    if (subtotal < rule.minOrder) {
      return NextResponse.json(
        {
          success: false,
          error: `Minimum order of ₹${rule.minOrder} required for ${rule.code}.`,
        },
        { status: 400 }
      );
    }

    let discount =
      rule.type === 'percent' ? Math.round((subtotal * rule.value) / 100) : rule.value;

    if (rule.maxDiscount && discount > rule.maxDiscount) {
      discount = rule.maxDiscount;
    }

    // Never allow negative order totals
    discount = Math.min(discount, subtotal);

    return NextResponse.json({
      success: true,
      code: rule.code,
      discount,
      finalTotal: Math.max(0, subtotal - discount),
      description: rule.description,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Validation failed' }, { status: 500 });
  }
}
