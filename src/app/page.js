import DarshanApp from '@/components/DarshanApp';

export default function HomePage() {
  return (
    <main className="min-h-dvh bg-canvas text-ivory px-4 py-6 sm:px-6 lg:px-10">
      <div className="mx-auto max-w-4xl space-y-8">
        <header className="flex items-center justify-between border-b border-border-subtle pb-5">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-ivory">
              Darshan <span className="text-diya font-semibold">दर्शन</span>
            </h1>
            <p className="text-sm sm:text-base text-moonstone mt-1">
              Midnight Sanctum · Sacred, uninterrupted viewing
            </p>
          </div>
          <div className="font-mono tabular-nums-strict text-sm sm:text-base text-moonstone bg-surface border border-border-subtle px-3.5 py-2 rounded-xl">
            14:22 / 24:10
          </div>
        </header>

        <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-xl sm:text-2xl font-semibold text-ivory">
            Typography &amp; Bilingual Check — अगला भाग · Next Episode
          </h2>
          <p className="text-base text-moonstone leading-relaxed max-w-prose">
            Headings use <span className="text-ivory font-medium">Bricolage Grotesque</span>, body and
            bilingual labels pair <span className="text-ivory font-medium">Plus Jakarta Sans</span> with{' '}
            <span className="text-ivory font-medium">Noto Sans Devanagari</span>, and timers use{' '}
            <span className="font-mono text-diya tabular-nums-strict">JetBrains Mono</span> so numbers never jitter.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 pt-2">
            {[
              { name: 'Canvas', hex: '#0A0D14', swatch: 'bg-canvas border border-border-subtle' },
              { name: 'Surface', hex: '#141A26', swatch: 'bg-surface border border-border-subtle' },
              { name: 'Diya Gold', hex: '#E6A832', swatch: 'bg-diya' },
              { name: 'Peacock', hex: '#1E7E7A', swatch: 'bg-peacock' },
              { name: 'Ivory', hex: '#F5EFE6', swatch: 'bg-ivory' },
              { name: 'Moonstone', hex: '#9EA6B5', swatch: 'bg-moonstone' },
            ].map((token) => (
              <div
                key={token.name}
                className="rounded-xl bg-surface-elevated border border-border-subtle p-3 space-y-2"
              >
                <div className={`h-10 w-full rounded-lg ${token.swatch}`} />
                <div className="text-xs font-medium text-ivory">{token.name}</div>
                <div className="font-mono text-xs text-moonstone">{token.hex}</div>
              </div>
            ))}
          </div>
        </section>

        <DarshanApp />
      </div>
    </main>
  );
}