import { NextResponse } from 'next/server';
import { getLiveProducts } from '@/services/liveDatabase';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const pageParam = searchParams.get('page');
    const limitParam = searchParams.get('limit');

    const products = await getLiveProducts();

    if (pageParam || limitParam) {
      const page = Math.max(1, Number(pageParam) || 1);
      const limit = Math.max(1, Math.min(100, Number(limitParam) || 24));
      const start = (page - 1) * limit;
      const paginated = products.slice(start, start + limit);

      return NextResponse.json({
        success: true,
        data: paginated,
        pagination: {
          page,
          limit,
          total: products.length,
          totalPages: Math.ceil(products.length / limit),
        },
      });
    }

    return NextResponse.json({ success: true, data: products });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
