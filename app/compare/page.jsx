import PageShell from '@/components/PageShell';
import PageHero from '@/components/PageHero';
import ComparisonTable from '@/components/ComparisonTable';
import Reveal from '@/components/Reveal';
import { COMPARISON, MEDIA, THROW_DISTANCE_LABEL } from '@/lib/iriz';
import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata({
  title: 'IRIZ vs. Budget Projectors — Side-by-Side | BluNeuron',
  description:
    'How the IRIZ mini projector compares to typical budget projectors in India on ANSI brightness, native 1080p resolution, smart OS, audio and connectivity.',
  path: '/compare',
});

// No "Voice Assistant" row. It read 'Built-in "Hey Google"', which was a
// Google TV claim the printed IRIZ box does not make — the box says Android 14
// and names no assistant. Removed rather than reworded: there is no confirmed
// assistant to put in the cell, and an empty one would be a comparison the
// table cannot support.
//
// "Video Decoding" IS NO LONGER HERE. It moved into COMPARISON (lib/iriz.js)
// as "Video playback", because the homepage comparison block shows that row
// and a row two pages share cannot live in a constant declared in one of
// them. It still renders on this page — COMPARISON.rows comes first below —
// and its IRIZ value is now FULL_SPEC_SHEET's exact wording rather than the
// shortened "Up to 8K (decode)" this list carried. Do not re-add it here.
const EXTRA_ROWS = [
  { label: 'Apps', icon: 'apps', iriz: 'Installed over Wi-Fi, on the device', other: 'Sideloading required, if supported' },
  { label: 'Chipset', icon: 'chip', iriz: 'Allwinner H723, Quad-core Cortex-A53', other: 'Often unnamed/unspecified' },
  // Read from lib/iriz.js rather than typed: this row and FULL_SPEC_SHEET's
  // "Projection Distance" are the same fact on two pages, and they drifted
  // apart once already.
  { label: 'Projection Distance', icon: 'distance', iriz: THROW_DISTANCE_LABEL, other: 'Varies, often more restrictive' },
];

export default function ComparePage() {
  const rows = [...COMPARISON.rows, ...EXTRA_ROWS];

  return (
    <PageShell>
      <PageHero
        eyebrow="IRIZ vs. Others"
        title='Not all "500 lumens" are the same.'
        subtitle="A side-by-side look at where the BluNeuron IRIZ pulls ahead of a typical budget projector."
        image={MEDIA.product.shot}
        imagePosition="62% 50%"
      />

      {/* THE SAME COMPONENT THE HOMEPAGE USES, over MORE ROWS. The homepage
          block shows COMPARISON_FEATURED_ROWS and ends in "See the full
          comparison →"; this is that full comparison, so the link comes off
          and every row goes on.

          `subheading={null}` because PageHero above already carries a
          subtitle, and two sentences of preamble stacked on one screen is
          one too many. The homepage block, which has no hero, keeps it. */}
      <ComparisonTable
        eyebrow="Full Comparison"
        heading="Every category, head to head."
        subheading={null}
        columns={COMPARISON.columns}
        rows={rows}
        showViewMore={false}
      />

      <section className="border-b border-border-subtle bg-black-soft py-16 sm:py-20">
        <div className="section-container max-w-2xl">
          <Reveal>
            <h2 className="text-2xl font-bold tracking-tighter text-white">A note on "lumens"</h2>
            <p className="mt-4 text-sm leading-relaxed text-white/60">
              Many budget projectors advertise "LED lumens" or "light source lumens" — a number measured at the
              bulb, before any glass, housing, or optical loss. It has no standardized relationship to what you
              actually see on the wall. ANSI lumens is the industry's standardized, independently measurable
              brightness metric. The BluNeuron IRIZ is rated at 500 true ANSI lumens — the number on the spec
              sheet is the number you get.
            </p>
          </Reveal>
        </div>
      </section>

      <section className="bg-black py-16 text-center sm:py-20">
        <div className="section-container">
          <Reveal>
            <a href="/specs" className="btn-secondary inline-flex">
              View Full Spec Sheet →
            </a>
          </Reveal>
        </div>
      </section>
    </PageShell>
  );
}
