import { ImageResponse } from 'next/og';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const rawSize = parseInt(searchParams.get('size') || '512', 10);
  const size = rawSize === 192 ? 192 : 512;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#0A0D14',
        }}
      >
        <div
          style={{
            width: Math.round(size * 0.72),
            height: Math.round(size * 0.72),
            borderRadius: '9999px',
            background: '#141A26',
            border: `${Math.max(4, Math.round(size * 0.022))}px solid #1E7E7A`,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {/* Glowing Diya Flame */}
          <div
            style={{
              width: Math.round(size * 0.22),
              height: Math.round(size * 0.28),
              borderRadius: '50% 50% 50% 50% / 65% 65% 35% 35%',
              background: '#E6A832',
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'center',
              paddingBottom: Math.round(size * 0.03),
            }}
          >
            <div
              style={{
                width: Math.round(size * 0.1),
                height: Math.round(size * 0.14),
                borderRadius: '50% 50% 50% 50% / 65% 65% 35% 35%',
                background: '#F5EFE6',
              }}
            />
          </div>
          {/* Lamp Bowl */}
          <div
            style={{
              marginTop: Math.round(size * 0.03),
              width: Math.round(size * 0.4),
              height: Math.round(size * 0.14),
              borderBottomLeftRadius: Math.round(size * 0.2),
              borderBottomRightRadius: Math.round(size * 0.2),
              borderTopLeftRadius: Math.round(size * 0.03),
              borderTopRightRadius: Math.round(size * 0.03),
              background: '#1E7E7A',
              borderTop: `${Math.max(3, Math.round(size * 0.015))}px solid #E6A832`,
            }}
          />
        </div>
      </div>
    ),
    {
      width: size,
      height: size,
      headers: {
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    }
  );
}